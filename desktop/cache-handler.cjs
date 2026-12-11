// Desktop pages are generated locally from immutable bundled content. Neither
// retain their response bodies in RAM nor write ISR files into an AppImage.
module.exports = class DesktopCacheHandler {
  async get() { return null; }
  async set() {}
  async revalidateTag() {}
  resetRequestCache() {}
};
