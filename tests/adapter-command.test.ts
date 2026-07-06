import assert from "node:assert/strict";
import test from "node:test";

import { parseAdapterCommand, runAdapterCommand } from "../src/shared/adapter-command";

test("adapter command parser accepts JSON arrays and shell-like quoted commands", () => {
  assert.deepEqual(parseAdapterCommand(JSON.stringify(["node", "-e", "console.log('ok')"])), ["node", "-e", "console.log('ok')"]);
  assert.deepEqual(parseAdapterCommand('node -e "console.log(1)" --flag'), ["node", "-e", "console.log(1)", "--flag"]);
  assert.deepEqual(parseAdapterCommand("   "), []);
});

test("adapter command runner passes input, returns stdout, and labels process failures", async () => {
  const stdout = await runAdapterCommand(
    [process.execPath, "-e", "process.stdin.on('data', (chunk) => process.stdout.write(String(chunk).toUpperCase()))"],
    "hello",
    {
      timeoutMs: 2_000,
      maxBuffer: 1024,
      env: process.env,
      adapterName: "Test adapter"
    }
  );

  assert.equal(stdout, "HELLO");

  await assert.rejects(
    runAdapterCommand([process.execPath, "-e", "process.stderr.write('bad input'); process.exit(7)"], "", {
      timeoutMs: 2_000,
      maxBuffer: 1024,
      env: process.env,
      adapterName: "Test adapter"
    }),
    /Test adapter exited with code 7: bad input/
  );
});

test("adapter command runner enforces maximum stdout size", async () => {
  await assert.rejects(
    runAdapterCommand([process.execPath, "-e", "process.stdout.write('x'.repeat(64))"], "", {
      timeoutMs: 2_000,
      maxBuffer: 8,
      env: process.env,
      adapterName: "Test adapter"
    }),
    /Test adapter output exceeded the maximum buffer size/
  );
});
