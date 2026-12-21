import { useEffect } from 'react';
import { startCms } from '@/lib/cms-editor';

export default function CmsRuntime() {
  useEffect(() => {
    if (window.location.pathname === '/cms') return;
    return startCms();
  }, []);
  return null;
}
