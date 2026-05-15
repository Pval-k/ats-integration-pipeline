# ATS integration (Greenhouse-style mock)

Pulls candidates and their upcoming interviews from local mock data and saves JSON to `output/integration-output.json`.

## Setup steps

1. Clone the repo and cd into the project folder.
2. Run `npm install`.
3. Create a `.env` file in the repo root.
4. Add `GREENHOUSE_API_KEY` to `.env`.

## Env variables

`GREENHOUSE_API_KEY` is required.
The script always writes to `output/integration-output.json` at the root of this repo.

## How to run

Run:

```bash
npm start
```

## How to test

Run `npm start` and open `output/integration-output.json`. You should see candidates and upcoming interviews in the required output shape.

`expected-output.json` in the repo root is what a correct mock run should match (same shape and values as the printed JSON). After a run, diff them:

```bash
diff expected-output.json output/integration-output.json
```

No output from `diff` means they match.
