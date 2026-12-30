/** Exercise per-platform system colours on the patched engine, inside the native platform suite's sessions. */
process.env.OYA_CHECK_NATIVE_SYSTEM_COLORS = '1';
await import('./native-platform.mjs');
