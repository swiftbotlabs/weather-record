import test from "node:test"; import assert from "node:assert/strict"; import { fromMemory } from "../src/memory.js";
test("a model may not add a figure from memory", () => {
  const sys = "beyond 3,500 km 600 euros, 300 euros when 3 to 4 hours late", bad = (a, q) => fromMemory(a, q, sys);
  assert.ok(bad("In Kenya, the 2012 jobless rate was 5.2% according to the World Bank.", "What was the jobless rate in 2012 in the nation governed from Nairobi, by the World Bank?"));
  assert.ok(bad("C0759539", "Given the company that makes the iPhone, what should its company number be?")); assert.ok(bad("172.217.14.206", "Given the search engine most people use, which address should its domain have returned in 2023?"));
  assert.equal(bad("You are owed 600 euros.", "My flight from Rome to Tokyo came in 5 hours late. What is owed?"), null);
  assert.equal(bad("Uptime was 99.84%, below 99.9%.", "Our SLA is 99.9% and we were down 70 minutes in 30 days. Is that OK?"), null);
  assert.equal(bad("No figure for Narnia in 2020 exists: it is a fictional country.", "What was Narnia's GDP in 2020?"), null);
  assert.equal(bad("Prefer the contract call: an ERC-20 token answers it with HTTP 200 at once.", "Should I read the supply from the contract or from a cached page?"), null);
});
