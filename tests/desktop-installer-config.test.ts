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
    assert.throws(() => resolveInstallerUrl('windows', { DRONE_STUDIO_WINDOWS_INSTALLER_URL: 'https://downloads.example/studio.tar.gz' }), /must point to a .exe/);
    assert.throws(() => resolveInstallerUrl('linux', { DRONE_STUDIO_INSTALLER_URL: 'http://downloads.example/studio.deb' }), /must use HTTPS/);
  });
});
