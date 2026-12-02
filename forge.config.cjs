module.exports = {
  packagerConfig: { name: 'Quote Studio', asar: true, executableName: 'Quote Studio' },
  rebuildConfig: {},
  makers: [
    { name: '@electron-forge/maker-zip', platforms: ['darwin'] },
    { name: '@electron-forge/maker-dmg', platforms: ['darwin'] },
  ],
};
