/* eslint-disable @typescript-eslint/no-require-imports */
// Zero extra dependencies: compile the Eurorack 16bit Sampler modules into an isolated temp dir
// and run conversion, mocked Web Serial protocol, and React UI tests with Node's test runner.
const { mkdtempSync, rmSync, mkdirSync, copyFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, dirname, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

const buildDir = mkdtempSync(join(tmpdir(), 'sampler-16bit-tests-'));
try {
  const compile = spawnSync(
    process.execPath,
    [
      require.resolve('typescript/bin/tsc'),
      '--outDir', buildDir,
      '--rootDir', '.',
      '--module', 'commonjs',
      '--target', 'ES2020',
      '--lib', 'ES2020,DOM',
      '--jsx', 'react-jsx',
      '--strict',
      '--skipLibCheck',
      '--esModuleInterop',
      'app/firmwares/apps/16bit-sampler/constants.ts',
      'app/firmwares/apps/16bit-sampler/wav.ts',
      'app/firmwares/apps/16bit-sampler/serial.ts',
      'app/firmwares/apps/16bit-sampler/preview.ts',
      'app/firmwares/apps/16bit-sampler/SplitKeyboard.tsx',
      'app/firmwares/apps/16bit-sampler/WaveformEditor.tsx',
      'app/firmwares/apps/16bit-sampler/MccFxPanel.tsx',
      'app/firmwares/apps/16bit-sampler/index.tsx',
      'node_modules/next/types/global.d.ts',
    ],
    { stdio: 'inherit' },
  );

  if (compile.status !== 0) {
    process.exitCode = compile.status || 1;
  } else {
    for (const css of ['app/firmwares/apps/16bit-sampler/sampler.module.css']) {
      const dest = join(buildDir, css);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(css, dest);
    }

    const tests = spawnSync(process.execPath, ['--test', 'tests/16bit-sampler.test.cjs'], {
      stdio: 'inherit',
      env: {
        ...process.env,
        SAMPLER_TEST_BUILD_DIR: buildDir,
        NODE_PATH: resolve('node_modules'),
      },
    });
    process.exitCode = tests.status ?? 1;
  }
} finally {
  rmSync(buildDir, { recursive: true, force: true });
}
