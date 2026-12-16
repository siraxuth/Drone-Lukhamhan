import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { installerAssets, resolveInstallerUrl } from '../src/app/api/studio/desktop-installer/config';

describe('desktop installer URLs', () => {
  test('resolves the expected release asset for every supported platform', () => {
    for (const [platform, asset] of Object.entries(installerAssets)) {
      const url = new URL(resolveInstallerUrl(platform as keyof typeof installerAssets, {}));
      assert.equal(url.protocol, 'https:');
      assert.ok(url.pathname.endsWith(asset.filename));
    }
  });

  test('allows HTTPS self-hosted mirrors with the expected package type', () => {
    assert.equal(resolveInstallerUrl('windows', { DRONE_STUDIO_WINDOWS_INSTALLER_URL: 'https://downloads.example/studio.exe?version=1' }), 'https://downloads.example/studio.exe?version=1');
  });

  test('uses the latest release for stale, insecure, or malformed mirror URLs', () => {
    for (const [platform, asset] of Object.entries(installerAssets)) {
      const key = platform as keyof typeof installerAssets;
      const defaultUrl = resolveInstallerUrl(key, {});
      for (const value of ['https://downloads.example/legacy.zip', `http://downloads.example/${asset.filename}`, 'invalid URL']) {
        assert.equal(resolveInstallerUrl(key, { [asset.env]: value }), defaultUrl);
      }
    }
  });
});
