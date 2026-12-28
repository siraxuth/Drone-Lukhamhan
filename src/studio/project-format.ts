// Both extensions carry the same versioned Drone Studio archive.
export const studioProjectExtension = '.drnx';
export const studioProjectExtensions = [studioProjectExtension, '.droneproj'];
export const studioProjectMime = 'application/vnd.lukhamhan.drone-studio+zip';

export function projectDestination(path: string) {
  return studioProjectExtensions.some(ext => path.toLowerCase().endsWith(ext))
    ? path : path + studioProjectExtension;
}
