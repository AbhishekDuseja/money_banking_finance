import * as math from "mathjs";
import regression from "regression";
import moment from "moment";
import { NseIndia } from "stock-nse-india";
import fs from "fs";
import { Parser } from "json2csv";

// --------------------------
// 0. Configurable Constants
// --------------------------
const EVENT_WINDOW = 30; // 👈 change this to any number of days (e.g., 3, 7, 10)

// --------------------------
// 1. Repo rate announcements
// --------------------------
const repoData = [
  { date: "2015-01-15", rate: 7.75, change: -0.25 },
  { date: "2015-03-04", rate: 7.50, change: -0.25 },
  { date: "2015-06-02", rate: 7.25, change: -0.25 },
  { date: "2015-09-29", rate: 6.75, change: -0.50 },
  { date: "2016-04-05", rate: 6.50, change: -0.25 },
  { date: "2016-10-04", rate: 6.25, change: -0.25 },
  { date: "2017-08-02", rate: 6.00, change: -0.25 },
  { date: "2018-06-06", rate: 6.25, change: 0.25 },
  { date: "2018-08-01", rate: 6.50, change: 0.25 },
  { date: "2019-02-07", rate: 6.25, change: -0.25 },
  { date: "2019-04-04", rate: 6.00, change: -0.25 },
  { date: "2019-06-06", rate: 5.75, change: -0.25 },
  { date: "2019-08-07", rate: 5.40, change: -0.35 },
  { date: "2020-02-06", rate: 5.15, change: -0.25 },
  { date: "2020-03-27", rate: 4.40, change: -0.75 },
  { date: "2020-05-22", rate: 4.00, change: -0.40 },
  { date: "2020-08-06", rate: 4.00, change: 0.00 },
  { date: "2020-10-09", rate: 4.00, change: 0.00 },
  { date: "2022-05-01", rate: 4.40, change: 0.40 },
  { date: "2022-06-08", rate: 4.90, change: 0.50 },
  { date: "2022-08-05", rate: 5.40, change: 0.50 },
  { date: "2022-09-30", rate: 5.90, change: 0.50 },
  { date: "2022-12-07", rate: 6.25, change: 0.35 },
  { date: "2023-02-08", rate: 6.50, change: 0.25 },
  { date: "2023-06-08", rate: 6.50, change: 0.00 },
  { date: "2024-09-18", rate: 6.50, change: 0.00 },
  { date: "2024-12-06", rate: 6.50, change: 0.00 },
  { date: "2025-02-07", rate: 6.25, change: -0.25 },
  { date: "2025-04-09", rate: 6.00, change: -0.25 },
  { date: "2025-06-06", rate: 5.75, change: -0.25 },
];

// --------------------------
// 2. Fetch Nifty historical data
// --------------------------
async function main() {
  const nse = new NseIndia();

  let niftyHist = [];
  try {
    const data = await nse.getIndexHistoricalData("NIFTY BANK", {
      start: new Date("2015-01-01"),
      end: new Date(),
    });

    data.forEach((item) => {
      if (item.data && item.data.indexCloseOnlineRecords) {
        item.data.indexCloseOnlineRecords.forEach((d) => {
          niftyHist.push({
            date: moment(d.TIMESTAMP).toDate(),
            close: d.EOD_CLOSE_INDEX_VAL,
          });
        });
      }
    });

    niftyHist.sort((a, b) => a.date - b.date);
  } catch (err) {
    console.error("Error fetching Nifty historical data:", err);
    return;
  }

  if (!niftyHist.length) {
    console.error("No stock data returned!");
    return;
  }

  // --------------------------
  // 3. Compute daily returns
  // --------------------------
  niftyHist.forEach((d, i) => {
    if (i === 0) d.return = 0;
    else d.return = (d.close - niftyHist[i - 1].close) / niftyHist[i - 1].close;
  });

  // --------------------------
  // 4. Compute EVENT_WINDOW-day returns after repo announcements
  // --------------------------
  const merged = repoData.map((r) => {
    const eventDate = moment(r.date);
    const idx = niftyHist.findIndex((d) => moment(d.date).isSameOrAfter(eventDate, "day"));

    if (idx === -1 || idx + EVENT_WINDOW >= niftyHist.length) {
      return {
        date: r.date,
        ΔRate: r.change,
        [`Return_${EVENT_WINDOW}day`]: null,
        quarter: moment(r.date).quarter(),
      };
    }

    const closeBefore = niftyHist[idx].close;
    const closeAfter = niftyHist[idx + EVENT_WINDOW].close;
    const retX = (closeAfter - closeBefore) / closeBefore;

    return {
      date: r.date,
      ΔRate: r.change,
      [`Return_${EVENT_WINDOW}day`]: retX,
      quarter: moment(r.date).quarter(),
    };
  });

  // --------------------------
  // 5. Correlation
  // --------------------------
  const valid = merged.filter((d) => d[`Return_${EVENT_WINDOW}day`] !== null);
  const deltaRates = valid.map((d) => d.ΔRate);
  const returns = valid.map((d) => d[`Return_${EVENT_WINDOW}day`]);
  const pearson = math.corr(deltaRates, returns);
  console.log(
    `Pearson correlation (ΔRepo Rate vs ${EVENT_WINDOW}-day Nifty return):`,
    pearson.toFixed(4)
  );

  // --------------------------
  // 6. Linear regression
  // --------------------------
  const regData = valid.map((d) => [d.ΔRate, d[`Return_${EVENT_WINDOW}day`]]);
  const result = regression.linear(regData, { precision: 6 });
  console.log("Linear regression: y = alpha + beta*x");
  console.log(result.string);

  // --------------------------
  // 7. Save CSV
  // --------------------------
  const parser = new Parser();
  const csv = parser.parse(merged);
  const filename = `merged_repo_niftyBANK_${EVENT_WINDOW}day.csv`;
  fs.writeFileSync(filename, csv);
  console.log(`✅ Merged ${EVENT_WINDOW}-day event data saved to ${filename}`);
}

main();
