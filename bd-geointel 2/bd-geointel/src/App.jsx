import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, PanelRightClose, PanelRightOpen, Sparkles } from 'lucide-react';
import AdminDashboard from './components/AdminDashboard';
import AiChatPanel from './components/AiChatPanel';
import ComparisonModal from './components/ComparisonModal';
import DistrictMap from './components/DistrictMap';
import DistrictProfile from './components/DistrictProfile';
import LocationSharingPanel from './components/LocationSharingPanel';
import MapView from './components/MapView';
import Navbar from './components/Navbar';
import PresentationPortal, { PrototypeLogin } from './components/PresentationPortal';
import { DISTRICTS_DATA } from './data/districtsData';
import { useGeolocationTracking } from './hooks/useGeolocationTracking';
import {
  cleanupLocationGroupSession,
  getLocationGroup,
  getLocationUser,
  LOCAL_ADMIN_TEST_EMAIL,
  LOCATION_ACCESS_TOKEN_KEY,
  logoutLocationUser
} from './lib/locationGroupsApi';
import { getSupabaseClient } from './lib/supabaseClient';
import { listPublishedObservations } from './lib/intelligenceApi';
import { mergePublishedDistrictData } from './lib/publishedDistrictData';
const ADMIN_ROLES = new Set(['Super Admin', 'Data Manager', 'Reviewer']);
const getFrontendRole = (account) =>
  account.roles?.some((role) => ADMIN_ROLES.has(role)) ? 'admin' : 'viewer';

const GoogleMapView = lazy(() => import('./components/GoogleMapView'));
const ZillaKnowledgeMap = lazy(() => import('./features/district-map/DistrictMap'));
const KnowledgeGraphWorkspace = lazy(() => import('./features/knowledge-graph/KnowledgeGraphWorkspace'));

export default function App() {
  const [sessionUser, setSessionUser] = useState(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'
  );
  const [accessToken, setAccessToken] = useState(() =>
    sessionStorage.getItem(LOCATION_ACCESS_TOKEN_KEY) || ''
  );
  const demoDistricts = DISTRICTS_DATA;
  const [publishedObservations, setPublishedObservations] = useState([]);
  const districts = useMemo(
    () => mergePublishedDistrictData(demoDistricts, publishedObservations),
    [demoDistricts, publishedObservations]
  );
  const [selectedDistrict, setSelectedDistrict] = useState(null);
  const [highlightedIds, setHighlightedIds] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [selectedDivision, setSelectedDivision] = useState('All Divisions');
  const [activeLayer, setActiveLayer] = useState('standard');
  const [activeTab, setActiveTab] = useState('ai');
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [isLocationSharingOpen, setIsLocationSharingOpen] = useState(false);
  const [locationGroup, setLocationGroup] = useState(null);
  const [locationSharingUser, setLocationSharingUser] = useState(null);
  const [locationSharingNotice, setLocationSharingNotice] = useState('');
  const [aiPromptToTrigger, setAiPromptToTrigger] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [activeView, setActiveView] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('knowledgeGraph')) return 'knowledge-graph';
    if (params.has('zillaMap') || params.has('zilla')) return 'zilla-map';
    return ['boundary', 'district', 'upazila'].some((key) => params.has(key))
      ? 'district-map'
      : 'presentation';
  });
  const promptRequestId = useRef(0);
  const liveLocation = useGeolocationTracking();

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return undefined;
    let active = true;
    if (!accessToken) {
      supabase.auth.getSession().then(({ data }) => {
        if (!active) return;
        const nextToken = data.session?.access_token || '';
        if (nextToken) {
          sessionStorage.setItem(LOCATION_ACCESS_TOKEN_KEY, nextToken);
          setAccessToken(nextToken);
        }
      });
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        sessionStorage.removeItem(LOCATION_ACCESS_TOKEN_KEY);
        setAccessToken('');
        setSessionUser(null);
        setIsPasswordRecovery(false);
        return;
      }
      if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true);
      if (session?.access_token) {
        sessionStorage.setItem(LOCATION_ACCESS_TOKEN_KEY, session.access_token);
        setAccessToken(session.access_token);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!accessToken || sessionUser) return undefined;
    let active = true;
    getLocationUser(accessToken)
      .then((account) => {
        if (!active) return;
        setSessionUser({
          id: account.id,
          email: account.email,
          name: account.display_name,
          roles: account.roles || [],
          role: getFrontendRole(account),
          isTestAccount: account.email === LOCAL_ADMIN_TEST_EMAIL
        });
      })
      .catch(() => {
        if (!active) return;
        sessionStorage.removeItem(LOCATION_ACCESS_TOKEN_KEY);
        setAccessToken('');
      });
    return () => { active = false; };
  }, [accessToken, sessionUser]);

  useEffect(() => {
    let active = true;
    const refreshPublishedObservations = () => {
      listPublishedObservations()
        .then((observations) => {
          if (!active) return;
          setPublishedObservations(observations);
        })
        .catch(() => {
          if (!active) return;
          setPublishedObservations([]);
        });
    };
    refreshPublishedObservations();
    window.addEventListener('focus', refreshPublishedObservations);
    window.addEventListener('bd-geointel:district-content-updated', refreshPublishedObservations);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshPublishedObservations);
      window.removeEventListener('bd-geointel:district-content-updated', refreshPublishedObservations);
    };
  }, []);

  useEffect(() => {
    const handleZillaNavigation = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.has('knowledgeGraph')) {
        setActiveView('knowledge-graph');
      } else
      if (params.has('zillaMap') || params.has('zilla')) {
        setActiveView('zilla-map');
      } else {
        setActiveView((view) => view === 'zilla-map' ? 'presentation' : view);
      }
    };
    window.addEventListener('popstate', handleZillaNavigation);
    return () => window.removeEventListener('popstate', handleZillaNavigation);
  }, []);

  useEffect(() => {
    if (activeView === 'admin' && sessionUser && sessionUser.role !== 'admin') {
      setActiveView('presentation');
    }
  }, [activeView, sessionUser]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedSearchQuery(searchQuery), 150);
    return () => window.clearTimeout(timeoutId);
  }, [searchQuery]);

  const filteredDistricts = useMemo(() => {
    const query = debouncedSearchQuery.normalize('NFC').toLowerCase().trim();

    return districts.filter((district) => {
      const matchDivision =
        selectedDivision === 'All Divisions' || district.division === selectedDivision;
      const searchableValues = [
        district.name,
        district.bnName,
        district.id,
        district.division,
        ...(district.aliases || []),
        ...(district.famousFor || []),
        ...(district.touristSpots || []),
        ...(district.majorRivers || []),
        ...(district.agriculture || [])
      ];
      const matchSearch = !query || searchableValues.some((value) =>
        value.normalize('NFC').toLowerCase().includes(query)
      );
      return matchDivision && matchSearch;
    });
  }, [districts, selectedDivision, debouncedSearchQuery]);

  const handleSelectDistrict = (district) => {
    setSelectedDistrict(district);
    setActiveTab('profile');
    if (!isSidebarOpen) setIsSidebarOpen(true);
  };

  const handleSelectDistrictByName = (nameOrId) => {
    const normalizedName = nameOrId.normalize('NFC').toLowerCase();
    const target = districts.find((district) =>
      [district.id, district.name, district.bnName, ...(district.aliases || [])]
        .some((value) => value.normalize('NFC').toLowerCase() === normalizedName)
    );
    if (target) handleSelectDistrict(target);
  };

  const handleAskAboutDistrict = (districtName) => {
    setActiveTab('ai');
    setAiPromptToTrigger({
      id: ++promptRequestId.current,
      text: `Tell me key geographic features, rivers, and attractions in ${districtName}`
    });
  };

  const handlePromptConsumed = (requestId) => {
    setAiPromptToTrigger((currentPrompt) =>
      currentPrompt?.id === requestId ? null : currentPrompt
    );
  };

  const handleReturnToDashboard = () => {
    const params = new URLSearchParams(window.location.search);
    params.delete('boundary');
    params.delete('district');
    params.delete('upazila');
    params.delete('zillaMap');
    params.delete('zilla');
    params.delete('metric');
    params.delete('lang');
    params.delete('compare');
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', nextUrl);
    setActiveView('presentation');
  };

  const handleOpenPortalPage = (page) => {
    const viewByPage = {
      overview: 'presentation',
      explorer: 'dashboard',
      boundaries: 'district-map',
      zilla: 'zilla-map',
      google: 'google-map'
    };

    setActiveView(viewByPage[page] || 'presentation');
  };

  const handleOpenAdmin = () => {
    if (sessionUser?.role === 'admin') setActiveView('admin');
  };

  const handleLogin = (account) => {
    setAccessToken(sessionStorage.getItem(LOCATION_ACCESS_TOKEN_KEY) || '');
    setSessionUser(account);
    if (account.isTestAccount) setActiveView('admin');
  };

  const handleApplicationSignOut = async () => {
    const token = sessionStorage.getItem(LOCATION_ACCESS_TOKEN_KEY) || accessToken;
    const groupId = locationGroup?.id ||
      sessionStorage.getItem('bd-geointel-active-location-group-v1');
    const userId = locationSharingUser?.id || sessionUser?.id;
    try {
      if (token && groupId && userId) {
        let activeGroup = locationGroup?.id === groupId ? locationGroup : null;
        if (!activeGroup) {
          try {
            activeGroup = await getLocationGroup(token, groupId);
          } catch (error) {
            if (error.status !== 404) throw error;
          }
        }
        if (activeGroup) {
          await cleanupLocationGroupSession(token, activeGroup, userId);
        }
      }

      await logoutLocationUser();
      sessionStorage.removeItem('bd-geointel-active-location-group-v1');
      setAccessToken('');
      setLocationGroup(null);
      setLocationSharingUser(null);
      setLocationSharingNotice('');
      setIsLocationSharingOpen(false);
      liveLocation.stopTracking();
      setActiveView('presentation');
      setSessionUser(null);
    } catch (error) {
      setLocationSharingNotice(`Could not safely sign out: ${error.message}`);
      setIsLocationSharingOpen(true);
    }
  };

  if (isPasswordRecovery) {
    return (
      <PrototypeLogin
        recoverySessionActive
        onRecoveryComplete={() => setIsPasswordRecovery(false)}
        onLogin={handleLogin}
      />
    );
  }

  if (!sessionUser) {
    return <PrototypeLogin onLogin={handleLogin} />;
  }

  if (activeView === 'admin' && sessionUser.role === 'admin') {
    return (
      <>
        <AdminDashboard
          districts={districts}
          isEditorOpen={isAdminOpen}
          onOpenEditor={() => setIsAdminOpen(true)}
          onCloseEditor={() => setIsAdminOpen(false)}
          onBack={() => setActiveView('presentation')}
          onOpenLocation={() => setIsLocationSharingOpen(true)}
          accessToken={accessToken}
          account={sessionUser}
          isTestMode={sessionUser.isTestAccount === true}
          onTokenChange={(token) => {
            if (token) sessionStorage.setItem(LOCATION_ACCESS_TOKEN_KEY, token);
            else sessionStorage.removeItem(LOCATION_ACCESS_TOKEN_KEY);
            setAccessToken(token || '');
          }}
          onAccountChange={(account) => setSessionUser(account)}
        />
        <LocationSharingPanel
          open={isLocationSharingOpen}
          onClose={() => setIsLocationSharingOpen(false)}
          group={locationGroup}
          memberName={sessionUser.name}
          currentLocation={liveLocation.position}
          locationStatus={liveLocation.status}
          isLocationTracking={liveLocation.isTracking}
          isGeolocationSupported={liveLocation.isSupported}
          onStartLocationTracking={liveLocation.startTracking}
          onStopLocationTracking={liveLocation.stopTracking}
          onGroupChange={setLocationGroup}
          onUserChange={setLocationSharingUser}
          externalNotice={locationSharingNotice}
        />
      </>
    );
  }

  if (activeView === 'presentation') {
    return (
      <>
        <PresentationPortal
          districts={districts}
          presenterName={sessionUser.name}
          userRole={sessionUser.role}
          onOpenPage={handleOpenPortalPage}
          onOpenAdmin={handleOpenAdmin}
          onOpenLocation={() => setIsLocationSharingOpen(true)}
          onSelectDistrict={(district) => {
            handleSelectDistrict(district);
            setActiveView('dashboard');
          }}
          onSignOut={handleApplicationSignOut}
        />
        <LocationSharingPanel
          open={isLocationSharingOpen}
          onClose={() => setIsLocationSharingOpen(false)}
          group={locationGroup}
          memberName={sessionUser.name}
          currentLocation={liveLocation.position}
          locationStatus={liveLocation.status}
          isLocationTracking={liveLocation.isTracking}
          isGeolocationSupported={liveLocation.isSupported}
          onStartLocationTracking={liveLocation.startTracking}
          onStopLocationTracking={liveLocation.stopTracking}
          onGroupChange={setLocationGroup}
          onUserChange={setLocationSharingUser}
          externalNotice={locationSharingNotice}
        />
      </>
    );
  }

  if (activeView === 'district-map') {
    return (
      <div className="relative h-screen w-screen">
        <DistrictMap />
        <button
          type="button"
          onClick={() => setIsLocationSharingOpen(true)}
          aria-label="Open live location sharing"
          title="Live location sharing"
          className="absolute bottom-20 right-4 z-[1100] grid h-11 w-11 place-items-center rounded-full border border-cyan-400/50 bg-slate-950/95 text-cyan-300 shadow-xl hover:bg-slate-800"
        >
          <MapPin className="h-5 w-5" />
        </button>
        <LocationSharingPanel
          open={isLocationSharingOpen}
          onClose={() => setIsLocationSharingOpen(false)}
          group={locationGroup}
          memberName={sessionUser.name}
          currentLocation={liveLocation.position}
          locationStatus={liveLocation.status}
          isLocationTracking={liveLocation.isTracking}
          isGeolocationSupported={liveLocation.isSupported}
          onStartLocationTracking={liveLocation.startTracking}
          onStopLocationTracking={liveLocation.stopTracking}
          onGroupChange={setLocationGroup}
          onUserChange={setLocationSharingUser}
          externalNotice={locationSharingNotice}
        />
        <button
          type="button"
          onClick={handleReturnToDashboard}
          aria-label="Return to presentation overview"
          title="Return to presentation overview"
          className="absolute right-3 top-3 z-[1100] inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs font-semibold text-slate-100 shadow-lg hover:bg-slate-800 sm:right-5 sm:top-5"
        >
          <MapPin className="h-4 w-4 text-emerald-400" />
          Back to overview
        </button>
      </div>
    );
  }

  if (activeView === 'zilla-map') {
    return (
      <Suspense fallback={
        <div role="status" className="grid h-dvh place-items-center bg-slate-950 text-sm text-slate-200">
          Loading district intelligence map…
        </div>
      }>
        <ZillaKnowledgeMap
          onBackToDashboard={handleReturnToDashboard}
          onOpenLocation={() => setIsLocationSharingOpen(true)}
        />
        <LocationSharingPanel
          open={isLocationSharingOpen}
          onClose={() => setIsLocationSharingOpen(false)}
          group={locationGroup}
          memberName={sessionUser.name}
          currentLocation={liveLocation.position}
          locationStatus={liveLocation.status}
          isLocationTracking={liveLocation.isTracking}
          isGeolocationSupported={liveLocation.isSupported}
          onStartLocationTracking={liveLocation.startTracking}
          onStopLocationTracking={liveLocation.stopTracking}
          onGroupChange={setLocationGroup}
          onUserChange={setLocationSharingUser}
          externalNotice={locationSharingNotice}
        />
      </Suspense>
    );
  }

  if (activeView === 'knowledge-graph') {
    return (
      <Suspense fallback={
        <div role="status" className="grid h-dvh place-items-center bg-slate-950 text-sm text-slate-200">
          Loading knowledge graph…
        </div>
      }>
        <KnowledgeGraphWorkspace onBackToDashboard={handleReturnToDashboard} />
      </Suspense>
    );
  }

  if (activeView === 'google-map') {
    return (
      <Suspense fallback={
        <div role="status" className="grid h-dvh place-items-center bg-slate-950 text-sm text-slate-200">
          Loading Google map view…
        </div>
      }>
        <GoogleMapView
          onBack={() => setActiveView('presentation')}
          onOpenLocation={() => setIsLocationSharingOpen(true)}
        />
        <LocationSharingPanel
          open={isLocationSharingOpen}
          onClose={() => setIsLocationSharingOpen(false)}
          group={locationGroup}
          memberName={sessionUser.name}
          currentLocation={liveLocation.position}
          locationStatus={liveLocation.status}
          isLocationTracking={liveLocation.isTracking}
          isGeolocationSupported={liveLocation.isSupported}
          onStartLocationTracking={liveLocation.startTracking}
          onStopLocationTracking={liveLocation.stopTracking}
          onGroupChange={setLocationGroup}
          onUserChange={setLocationSharingUser}
          externalNotice={locationSharingNotice}
        />
      </Suspense>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 font-sans text-slate-100">
      <Navbar
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        selectedDivision={selectedDivision}
        setSelectedDivision={setSelectedDivision}
        onOpenCompare={() => setIsCompareOpen(true)}
        onOpenPresentation={() => setActiveView('presentation')}
        onOpenDistrictExplorer={() => setActiveView('dashboard')}
        activeLayer={activeLayer}
        setActiveLayer={setActiveLayer}
        onOpenAdmin={sessionUser.role === 'admin' ? handleOpenAdmin : undefined}
        onOpenDistrictMap={() => setActiveView('district-map')}
        onOpenKnowledgeGraph={() => {
          const params = new URLSearchParams(window.location.search);
          params.set('knowledgeGraph', '1');
          params.delete('zillaMap');
          params.delete('zilla');
          const query = params.toString();
          window.history.pushState({ knowledgeGraph: true }, '', `${window.location.pathname}?${query}${window.location.hash}`);
          setActiveView('knowledge-graph');
        }}
        onOpenZillaMap={() => {
          const params = new URLSearchParams(window.location.search);
          params.set('zillaMap', '1');
          params.set('lang', params.get('lang') || 'en');
          const query = params.toString();
          window.history.pushState({ zillaMap: true }, '', `${window.location.pathname}?${query}${window.location.hash}`);
          setActiveView('zilla-map');
        }}
        onOpenGoogleMap={() => setActiveView('google-map')}
        districts={districts}
        onSelectDistrict={handleSelectDistrict}
        currentView="dashboard"
        user={sessionUser}
        onLogout={handleApplicationSignOut}
      />

      <div className="relative flex flex-1 overflow-hidden">
        <div className="relative h-full flex-1">
          <MapView
            districts={filteredDistricts}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={handleSelectDistrict}
            highlightedIds={highlightedIds}
            activeLayer={activeLayer}
            currentLocation={liveLocation.position}
            locationStatus={liveLocation.status}
            isLocationTracking={liveLocation.isTracking}
            locationError={liveLocation.error}
            isGeolocationSupported={liveLocation.isSupported}
            onStartLocationTracking={liveLocation.startTracking}
            onStopLocationTracking={liveLocation.stopTracking}
            locationGroup={locationGroup}
            locationUserId={locationSharingUser?.id}
            onOpenSharing={() => setIsLocationSharingOpen(true)}
          />

          {filteredDistricts.length === 0 && (
            <div
              role="status"
              className="absolute left-4 top-20 z-20 max-w-xs rounded-lg border border-amber-500/40 bg-slate-900/95 px-3 py-2 text-xs text-amber-100 shadow-lg"
            >
              No districts match the current search and division filters.
            </div>
          )}

          {selectedDistrict && !filteredDistricts.some(({ id }) => id === selectedDistrict.id) && (
            <div
              role="status"
              className="absolute left-4 top-20 z-20 max-w-xs rounded-lg border border-amber-500/40 bg-slate-900/95 px-3 py-2 text-xs text-amber-200 shadow-lg"
            >
              {selectedDistrict.name} remains selected but is hidden by the current filters.
            </div>
          )}

          <div className="absolute right-4 top-4 z-20">
            <button
              type="button"
              onClick={() => setIsSidebarOpen((isOpen) => !isOpen)}
              className="rounded-xl border border-slate-700 bg-slate-900/95 p-2 text-slate-300 shadow-xl transition hover:bg-slate-800 hover:text-white"
              aria-label={isSidebarOpen ? 'Collapse intelligence panel' : 'Expand intelligence panel'}
              title={isSidebarOpen ? 'Collapse Intelligence Panel' : 'Expand Intelligence Panel'}
            >
              {isSidebarOpen
                ? <PanelRightClose className="h-4 w-4" />
                : <PanelRightOpen className="h-4 w-4 text-emerald-400" />}
            </button>
          </div>
        </div>

        <aside
          className={`${isSidebarOpen ? 'flex' : 'hidden'} absolute bottom-0 left-0 right-0 z-20 h-[58dvh] max-h-[75dvh] flex-col rounded-t-xl border-t border-slate-800 bg-slate-900 shadow-2xl transition-all duration-300 md:relative md:bottom-auto md:left-auto md:right-auto md:h-full md:max-h-none md:w-[420px] md:rounded-none md:border-l md:border-t-0 lg:w-[460px]`}
        >
          <div className="flex items-center gap-1.5 border-b border-slate-800 bg-slate-950/60 p-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('ai')}
              className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
                activeTab === 'ai'
                  ? 'border border-indigo-500/30 bg-indigo-600/20 text-indigo-300'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              <span>Geo-Copilot Prototype</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!selectedDistrict && districts.length > 0) setSelectedDistrict(districts[0]);
                setActiveTab('profile');
              }}
              className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
                activeTab === 'profile'
                  ? 'border border-emerald-500/30 bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <MapPin className="h-3.5 w-3.5 text-emerald-400" />
              <span>District Profile</span>
            </button>
          </div>

          <div className="min-h-0 flex-1">
            {activeTab === 'ai' ? (
              <AiChatPanel
                onHighlightDistricts={setHighlightedIds}
                onSelectDistrictByName={handleSelectDistrictByName}
                initialPrompt={aiPromptToTrigger}
                onPromptConsumed={handlePromptConsumed}
              />
            ) : (
              <DistrictProfile
                district={selectedDistrict}
                onClose={() => setSelectedDistrict(null)}
                onCompare={() => setIsCompareOpen(true)}
                onAskAboutDistrict={handleAskAboutDistrict}
              />
            )}
          </div>
        </aside>
      </div>

      <ComparisonModal
        isOpen={isCompareOpen}
        onClose={() => setIsCompareOpen(false)}
        allDistricts={districts}
        initialDistrict={selectedDistrict}
      />
      <LocationSharingPanel
        open={isLocationSharingOpen}
        onClose={() => setIsLocationSharingOpen(false)}
        group={locationGroup}
        memberName={sessionUser.name}
        currentLocation={liveLocation.position}
        locationStatus={liveLocation.status}
        isLocationTracking={liveLocation.isTracking}
        isGeolocationSupported={liveLocation.isSupported}
        onStartLocationTracking={liveLocation.startTracking}
        onStopLocationTracking={liveLocation.stopTracking}
        onGroupChange={setLocationGroup}
        onUserChange={setLocationSharingUser}
        externalNotice={locationSharingNotice}
      />
    </div>
  );
}
