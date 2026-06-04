const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * Metro - sadece bu projeyi paketle (başka proje bundle'ı gelmesin)
 */
const projectRoot = __dirname;
const config = {
  projectRoot,
  watchFolders: [projectRoot],
  resolver: {
    blockList: [/\.venv\/.*/],
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
