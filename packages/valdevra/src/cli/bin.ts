#!/usr/bin/env node
import { runValdevraCli } from './index.ts';

const exitCode = await runValdevraCli(process.argv.slice(2));
process.exitCode = exitCode;
