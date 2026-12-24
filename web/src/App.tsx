import { initApp } from '@freeappstore/sdk';
import { type NavItem, Shell, useToast } from '@freeappstore/sdk/ui';
import { useEffect, useState } from 'react';
import { studio, useStudio } from './lib/studio';
import { New } from './screens/New';
import { Works } from './screens/Works';
import { Workspace } from './screens/Workspace';
import { Icon, IconButton } from './ui';

export const fas = initApp({ appId: 'sculpture' });
const NAV: NavItem[] = [{ label: 'Sculpt', href: '/', icon: <Icon name="sculpt" /> }, { label: 'Make', href: '/make', icon: <Icon name="make" /> }, { label: 'Works', href: '/works', icon: <Icon name="works" /> }];
const here = () => typeof location === 'undefined' ? '/' : location.pathname.replace(/\/+$/, '') || '/';
function Say() { const t = useToast(); useEffect(() => { studio.say = (text, bad) => t.show(text, { variant: bad ? 'error' : 'success', duration: bad ? 7000 : 4500 }); }, [t]); return null; }
export default function App() {
  const [at, set] = useState(here), [fresh, setFresh] = useState(false), v = useStudio();
  const go = (to: string) => { if (to !== here()) history.pushState(null, '', to); set(to); };
  useEffect(() => { const f = () => set(here()), out = () => { if (document.visibilityState === 'hidden') void studio.flush(); }, warn = (e: BeforeUnloadEvent) => { if (!studio.v.saved) { void studio.flush(); e.preventDefault(); } }; addEventListener('popstate', f); document.addEventListener('visibilitychange', out); addEventListener('beforeunload', warn); return () => { removeEventListener('popstate', f); document.removeEventListener('visibilitychange', out); removeEventListener('beforeunload', warn); }; }, []);
  const works = at === '/works', state = v.unsaved ? 'Not saved' : v.saving || !v.saved ? 'Saving' : 'Saved';
  return <Shell app={fas} appName="Sculpture" nav={NAV} navPlacement="bottom" onNavigate={go}
    headerActions={<>{v.ready && !works ? <span className={`hidden max-w-56 truncate text-sm sm:block ${v.unsaved ? 'text-danger' : 'text-muted'}`}>{v.name}, {state.toLowerCase()}</span> : null}{works ? null : <><IconButton icon="undo" label="Undo" disabled={!v.undo || !!v.busy} onClick={() => studio.undo()} /><IconButton icon="redo" label="Redo" disabled={!v.redo || !!v.busy} onClick={() => studio.redo()} /></>}<IconButton icon="plus" label="New piece" onClick={() => setFresh(true)} /></>}
    about={<>Sculpture is a free studio for 3D sculpting, 3D printing and working drawings. Your works stay on this device. The figures begin from MakeHuman’s core assets by Data Collection AB, Joel Palmius and Jonas Hauquier, released under CC0. Part of <a href="https://freeappstore.online" className="text-accent underline">freeappstore.online</a>.</>}>
    <Say />
    <div className="relative min-h-0 flex-1 overflow-hidden">
      {works ? <Works go={go} onNew={() => setFresh(true)} /> : <Workspace making={at === '/make'} />}
      {fresh ? <New onClose={() => setFresh(false)} onStart={() => { setFresh(false); if (at !== '/') go('/'); }} /> : null}
      {v.unsaved && !works ? <p role="alert" className="absolute inset-x-3 top-3 z-30 m-0 rounded-xl bg-danger-soft p-3 text-base text-danger">{v.unsaved}</p> : null}
    </div>
  </Shell>;
}
