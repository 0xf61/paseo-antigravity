// Transports on Windows launch through the Job Object helper, which providers prepare
// asynchronously before connecting. Tests that call createTransport directly get it here.
import { prepareWindowsHelper } from "../server/windows-job.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Give every test process an isolated plugin-data root so tests never read the host's real
// ~/.paseo account state (a non-default active account would inject accountId and slow status).
// Tests that manage accounts set their own PASEO_HOME and override this.
process.env.PASEO_HOME = mkdtempSync(join(tmpdir(), "agy-test-paseo-home-"));

if (process.platform === "win32") await prepareWindowsHelper();
