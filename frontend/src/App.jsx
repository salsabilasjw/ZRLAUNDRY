import { useCallback, useEffect, useState } from 'react';
import Navbar from './components/Navbar';
import Home from './components/Home';
import CashierPOS from './components/CashierPOS';
import MemberPortal from './components/MemberPortal';
import Chatbox from './components/ChatBox';
import { getMemberToken, memberApi } from './services/api';

const resolveViewFromPath = () => {
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (path === '/kasir' || path === '/admin' || path === '/staff') {
    return 'cashier';
  }
  if (path === '/member') {
    return 'member';
  }
  return 'home';
};

export default function App() {
  const [currentView, setCurrentView] = useState(resolveViewFromPath);
  const [memberInitialTab, setMemberInitialTab] = useState('login');
  const [isChatOpen, setIsChatOpen] = useState(false);

  // State Member & Navigasi Cepat
  const [loggedInMember, setLoggedInMember] = useState(null);
  const [isMemberActive, setIsMemberActive] = useState(false);
  const [memberQuotaInfo, setMemberQuotaInfo] = useState(null);
  const [selectedServiceRequest, setSelectedServiceRequest] = useState(null);
  const [trackRequest, setTrackRequest] = useState(null);

  const handleMemberSessionChange = useCallback((session) => {
    if (!session?.member) {
      setLoggedInMember(null);
      setIsMemberActive(false);
      setMemberQuotaInfo(null);
      return;
    }

    const member = session.member;
    const active = Boolean(session.isActive);
    setLoggedInMember(member);
    setIsMemberActive(active);
    setMemberQuotaInfo(
      active
        ? {
            memberCode: member.member_code,
            quotaKg: Number(member.quota_kg ?? 60),
            usedKg: Number(member.used_kg ?? 0),
            remainingKg: Number(member.remaining_kg ?? 0),
          }
        : null
    );
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentView(resolveViewFromPath());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Muat sesi member otomatis jika token member sudah ada
  useEffect(() => {
    if (!getMemberToken()) return;
    let isMounted = true;
    memberApi
      .getProfile()
      .then((res) => {
        if (isMounted && res.data?.member) {
          handleMemberSessionChange({
            member: res.data.member,
            isActive: Boolean(res.data.isActive),
          });
        }
      })
      .catch(() => {
        memberApi.logout();
      });
    return () => {
      isMounted = false;
    };
  }, [handleMemberSessionChange]);

  const scrollToSection = (id) => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setCurrentView('home');
    setTimeout(() => {
      const element = document.getElementById(id);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 50);
  };

  const openMemberPortal = (tab = 'login') => {
    setMemberInitialTab(tab);
    if (window.location.pathname !== '/member') {
      window.history.pushState({}, '', '/member');
    }
    setCurrentView('member');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectService = (title) => {
    setSelectedServiceRequest({ title, ts: Date.now() });
    scrollToSection('portal');
  };

  const handleQuickTrack = (receiptCode) => {
    setTrackRequest({ receiptCode, ts: Date.now() });
    scrollToSection('track');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans flex flex-col relative">
      {currentView !== 'cashier' && (
        <Navbar
          scrollToSection={scrollToSection}
          currentView={currentView}
          openMemberPortal={openMemberPortal}
          loggedInMember={loggedInMember}
        />
      )}

      <main className="flex-1 w-full">
        {currentView === 'home' ? (
          <Home
            scrollToSection={scrollToSection}
            openAIChat={() => setIsChatOpen(true)}
            isMemberActive={isMemberActive}
            memberQuotaInfo={memberQuotaInfo}
            setIsMemberActive={setIsMemberActive}
            setMemberQuotaInfo={setMemberQuotaInfo}
            selectedServiceRequest={selectedServiceRequest}
            onSelectService={handleSelectService}
            trackRequest={trackRequest}
            onQuickTrack={handleQuickTrack}
            onOpenMemberPage={openMemberPortal}
            loggedInMember={loggedInMember}
          />
        ) : currentView === 'member' ? (
          <MemberPortal
            initialTab={memberInitialTab}
            onBackToHome={() => scrollToSection('beranda')}
            onOrderNow={() => scrollToSection('portal')}
            onMemberSessionChange={handleMemberSessionChange}
          />
        ) : (
          <CashierPOS onBackToHome={() => scrollToSection('beranda')} />
        )}
      </main>

      {currentView === 'home' && (
        <Chatbox isOpen={isChatOpen} setIsOpen={setIsChatOpen} />
      )}
    </div>
  );
}