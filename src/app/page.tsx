import { HomeHero } from "@/components/HomeHero";
import { HowItWorks } from "@/components/HowItWorks";
import { TodayStyle } from "@/components/TodayStyle";
import { HomeSections } from "@/components/HomeSections";

export default function HomePage() {
  return (
    <div>
      <HomeHero />
      <HowItWorks />
      <TodayStyle />
      <HomeSections />
    </div>
  );
}
