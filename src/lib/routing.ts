export type PortalMode = 'path' | 'hash' | 'query';

export interface ParsedLocationState {
  pathname: string;
  searchQuery: string;
  isPortal: boolean;
  portalMode: PortalMode;
}

function normalizePathname(raw: string): string {
  const cleaned = raw.trim() || '/';
  const withSlash = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  return withSlash.length > 1 && withSlash.endsWith('/') ? withSlash.slice(0, -1) : withSlash;
}

export function isHiddenPortalPath(pathname: string): boolean {
  const norm = normalizePathname(pathname);
  return norm === '/admin' || norm.startsWith('/admin/') || norm === '/platform-admin' || norm.startsWith('/platform-admin/') || norm === '/rider' || norm.startsWith('/rider/');
}

export function parseLocationState(
  rawPathname: string,
  rawSearch: string,
  rawHash: string
): ParsedLocationState {
  const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);
  const portalParam = (params.get('portal') || '').trim().toLowerCase();
  const searchQuery = params.get('q') || '';

  if (portalParam === 'admin') {
    return {
      pathname: '/admin',
      searchQuery,
      isPortal: true,
      portalMode: 'query',
    };
  }

  if (portalParam === 'rider') {
    return {
      pathname: '/rider',
      searchQuery,
      isPortal: true,
      portalMode: 'query',
    };
  }

  const trimmedHash = rawHash.trim();
  if (trimmedHash) {
    const withoutPound = trimmedHash.startsWith('#') ? trimmedHash.slice(1) : trimmedHash;
    const [hashPathRaw, hashSearchRaw = ''] = withoutPound.split('?');
    const hashParams = new URLSearchParams(hashSearchRaw);
    const hashLower = hashPathRaw.trim().toLowerCase();

    if (hashLower === 'admin' || hashLower === '/admin' || hashLower.startsWith('/admin/')) {
      return {
        pathname: normalizePathname(hashPathRaw),
        searchQuery: hashParams.get('q') || searchQuery,
        isPortal: true,
        portalMode: 'hash',
      };
    }

    if (hashLower === 'rider' || hashLower === '/rider' || hashLower.startsWith('/rider/')) {
      return {
        pathname: normalizePathname(hashPathRaw),
        searchQuery: hashParams.get('q') || searchQuery,
        isPortal: true,
        portalMode: 'hash',
      };
    }

    if (withoutPound.startsWith('/')) {
      const normalizedHashPath = normalizePathname(hashPathRaw);
      return {
        pathname: normalizedHashPath,
        searchQuery: hashParams.get('q') || searchQuery,
        isPortal: isHiddenPortalPath(normalizedHashPath),
        portalMode: 'hash',
      };
    }
  }

  const normalizedPath = normalizePathname(rawPathname);
  return {
    pathname: normalizedPath,
    searchQuery,
    isPortal: isHiddenPortalPath(normalizedPath),
    portalMode: 'path',
  };
}

export function resolveNavigationTarget(
  target: string,
  currentSearch: string,
  currentHash: string
): string {
  const trimmed = target.trim() || '/';

  if (trimmed.startsWith('#')) {
    return `/${trimmed}`;
  }

  if (trimmed.startsWith('?')) {
    return `/${trimmed}`;
  }

  const [targetPathRaw, targetQueryRaw = ''] = trimmed.split('?');
  const targetPath = normalizePathname(targetPathRaw);

  if (isHiddenPortalPath(targetPath)) {
    const params = new URLSearchParams(currentSearch.startsWith('?') ? currentSearch.slice(1) : currentSearch);
    const currentPortal = (params.get('portal') || '').trim().toLowerCase();
    if (currentPortal === 'admin' || currentPortal === 'rider') {
      const nextPortal = targetPath.startsWith('/rider') ? 'rider' : 'admin';
      params.set('portal', nextPortal);
      return `/?${params.toString()}`;
    }
    if (currentHash.startsWith('#/')) {
      return `/#${targetPath}`;
    }
    return `/#${targetPath}`;
  }

  // Exiting portals or navigating across regular customer routes: keep clean root/path URL
  return targetQueryRaw ? `${targetPath}?${targetQueryRaw}` : targetPath;
}
