'use strict';
// Stage an internal installer outside the checkout. No install, publish or updates.
const fs = require('node:fs');
const path = require('node:path');
const { version, devDependencies } = require('../package.json');
const [build, engine, output, electronDist] = process.argv.slice(2);
if (
  !/^[1-9]\d*$/.test(build) ||
  !engine ||
  !output ||
  !fs.statSync(path.join(engine, 'gleam.exe')).isFile()
) {
  throw Error(
    'Usage: node desktop/finance-pilot/stage.cjs BUILD ENGINE_DIR NEW_STAGE_DIR [ELECTRON_CACHE]',
  );
}
const stage = path.resolve(output);
if (fs.existsSync(path.join(stage, '..', 'package')))
  throw Error('Use a new staging root to preserve previous packages');
fs.mkdirSync(stage);
const productName = 'Gleam Finance Pilot';
const files = ['main.cjs', 'preload.cjs', 'local.cjs'];
for (const file of files)
  fs.copyFileSync(path.join(__dirname, file), path.join(stage, file));
function write(file, data) {
  fs.writeFileSync(
    path.join(stage, file),
    JSON.stringify(data, null, 2) + '\n',
    { flag: 'wx' },
  );
}
write('package.json', {
  name: 'gleam-finance-preview',
  private: true,
  version: version + '-finance.' + build,
  main: 'main.cjs',
  productName,
  author: 'Gleam',
  description: 'Offline bank and ledger review for internal evaluation',
});
write('builder.json', {
  // Preserve the Preview install identity for in-place upgrades.
  appId: 'ai.gleam.finance.preview',
  productName,
  electronVersion: devDependencies.electron,
  electronDist: electronDist ? path.resolve(electronDist) : undefined,
  electronLanguages: ['en-US', 'zh-CN'],
  asar: true,
  npmRebuild: false,
  publish: null,
  directories: { output: path.join(stage, '..', 'package') },
  files: [...files, 'package.json'],
  extraResources: [
    { from: path.resolve(engine), filter: ['gleam.exe'], to: 'bin' },
  ],
  win: {
    target: 'nsis',
    icon: path.resolve(__dirname, '../../assets/gleam.ico'),
  },
  nsis: {
    include: path.resolve(__dirname, 'target.nsh'),
    artifactName: 'Gleam-Finance-Pilot-Setup.exe',
    deleteAppDataOnUninstall: false,
    allowToChangeInstallationDirectory: true,
    createStartMenuShortcut: true,
    allowElevation: false,
    createDesktopShortcut: false,
    perMachine: false,
    runAfterFinish: false,
    oneClick: false,
  },
});
