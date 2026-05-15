import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHarvestAuthorizationHeader } from './providers/greenhouseApiUtils.js';
import { buildCandidateOutput, isUpcomingInterview } from './transform.js';
import { createGreenhouseMockProvider } from './providers/greenhouseMockDataProvider.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outputPath = path.join(__dirname, '..', 'output', 'integration-output.json');

//main program: load candidates, load their interviews, filter to upcoming only, write one big array to a file
async function main() {
  const apiKey = process.env.GREENHOUSE_API_KEY?.trim();
  if (!apiKey) {
    console.error('Set GREENHOUSE_API_KEY in .env.');
    process.exit(1);
  }

  const authorizationHeader = buildHarvestAuthorizationHeader(apiKey);
  const provider = createGreenhouseMockProvider({ authorizationHeader, apiKey });
  const candidates = await provider.listCandidatesAll();
  const now = new Date();
  const output = [];

  //loop through each candidate and get their upcoming interviews
  for (const candidate of candidates) {
    const appIds = Array.isArray(candidate.application_ids) ? candidate.application_ids : [];
    const upcoming = [];

    for (const appId of appIds) {
      const interviews = await provider.listScheduledInterviewsByApplication(appId);
      for (const row of interviews) {
        //check if the interview is upcoming
        if (isUpcomingInterview(row, now)) upcoming.push(row);
      }
    }

    output.push(buildCandidateOutput(candidate, upcoming));
  }

  //write the output to a file
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(output, null, 2));
  console.error(`Wrote ${output.length} candidates to ${outputPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
