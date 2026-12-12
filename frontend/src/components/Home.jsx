import HeroSection from './HeroSection';
import AboutSection from './AboutSection';
import ServicesSection from './ServicesSection';
import PortalAndTrackSection from './PortalAndTrackSection';
import ContactSection from './ContactSection';

export default function Home({
  scrollToSection,
  openAIChat,
  isMemberActive,
  memberQuotaInfo,
  setIsMemberActive,
  setMemberQuotaInfo,
  selectedServiceRequest,
  onSelectService,
  trackRequest,
  onQuickTrack,
}) {
  return (
    <div className="space-y-16">
      <HeroSection
        scrollToSection={scrollToSection}
        onQuickTrack={onQuickTrack}
      />
      <AboutSection />
      <ServicesSection 
        scrollToSection={scrollToSection} 
        isMemberActive={isMemberActive}
        memberQuotaInfo={memberQuotaInfo}
        onSelectService={onSelectService}
      />
      <PortalAndTrackSection 
        openAIChat={openAIChat} 
        isMemberActive={isMemberActive}
        memberQuotaInfo={memberQuotaInfo}
        setIsMemberActive={setIsMemberActive}
        setMemberQuotaInfo={setMemberQuotaInfo}
        selectedServiceRequest={selectedServiceRequest}
        trackRequest={trackRequest}
      />
      <ContactSection />
    </div>
  );
}