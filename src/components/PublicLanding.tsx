import {
  ArrowRight,
  Camera,
  ClipboardCheck,
  Globe2,
  Leaf,
  Palette,
  Scale,
  Sprout,
  Phone,
  UsersRound,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useDemo } from "@/contexts/DemoContext";
import { useLanguage } from "@/contexts/LanguageContext";
import PotatoLifeCycle from "@/pages/PotatoLifeCycle";
import "@/public-landing.css";

type BuyerPreview = "overview" | "news" | "find";

type FarmerPreview = "photos" | "today" | "diary";

const buyerPath = "/marketplace/buyer.html";
function homeImageSources(src: string, width: number) {
  return [240, 640, 960].map(size => `${src.replace(".webp", `-${size}.webp`)} ${size}w`).concat(`${src} ${width}w`).join(", ");
}
const homeThemes = [
  { id: "river", name: "River", bn: "নদী", color: "#edf6f8" },
  { id: "monsoon", name: "Monsoon", bn: "বর্ষা", color: "#e1efeb" },
  { id: "sky", name: "Sky", bn: "আকাশ", color: "#e6eefb" },
  { id: "paddy", name: "Paddy", bn: "ধানক্ষেত", color: "#edf2df" },
] as const;

export default function PublicLanding() {
  const { language, setLanguage } = useLanguage();
  const { setDemo } = useDemo();
  const bn = language === "bn";
  const [farmerPanels, setFarmerPanels] = useState<{ active: FarmerPreview; cards: FarmerPreview[] }>({
    active: "photos", cards: ["today", "diary"],
  });
  const farmerPreview = farmerPanels.active;
  const [buyerPanels, setBuyerPanels] = useState<{ active: BuyerPreview; cards: BuyerPreview[] }>({
    active: "overview", cards: ["news", "find"],
  });

  function showBuyerPreview(preview: BuyerPreview) {
    setBuyerPanels(current => ({ active: preview, cards: current.cards.map(card => card === preview ? current.active : card) }));
    requestAnimationFrame(() => {
      document.getElementById("business-title")?.focus({ preventScroll: true });
      document.getElementById("business")?.scrollIntoView({ block: "start" });
    });
  }

  function showFarmerPreview(preview: FarmerPreview) {
    setFarmerPanels(current => ({
      active: preview,
      cards: current.cards.map(card => card === preview ? current.active : card),
    }));
    requestAnimationFrame(() => {
      const heading = document.getElementById("workflow-title");
      heading?.focus({ preventScroll: true });
      document.getElementById("how-it-works")?.scrollIntoView({ block: "start" });
    });
  }
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("alusathi-home-theme");
      return homeThemes.find(item => item.id === saved)?.id || "river";
    } catch {
      return "river";
    }
  });

  function chooseTheme(value: typeof homeThemes[number]["id"]) {
    setTheme(value);
    try {
      localStorage.setItem("alusathi-home-theme", value);
      window.dispatchEvent(new Event("alusathi-theme-change"));
    } catch {
      // Colour preview still works when browser storage is unavailable.
    }
  }

  function enterBuyerPage() {
    try {
      sessionStorage.setItem("alusathi-role", "buyer");
      sessionStorage.setItem("alusathi-demo", "false");
    } catch {
      // The buyer page remains available when browser storage is blocked.
    }
  }

  const steps = bn
    ? [
        [Camera, "ছবি ও জমির তথ্য দিন"],
        [ClipboardCheck, "আজকের কাজ গুছিয়ে নিন"],
        [Sprout, "অগ্রগতি খাতায় রাখুন"],
      ] as const
    : [
        [Camera, "Add a photo and your field details"],
        [ClipboardCheck, "Organise today’s tasks"],
        [Sprout, "Keep your progress in Khata"],
      ] as const;

  const farmerContent = { today: {
    image: "/alusathi-home-today-work-v3.webp",
    imageWidth: 1122,
    alt: bn ? "খড়ের টুপি পরা একজন প্রবীণ কৃষক আলুর জমিতে আগাছা তুলছেন" : "An older farmer in a straw hat weeding a potato field",
    eyebrow: bn ? "প্রতিদিনের মাঠের কাজ" : "Your field, day by day",
    cardTitle: bn ? "আজকের কাজ" : "Today's tasks",
    title: bn ? "আজকের কাজ" : "Today's tasks",
    intro: bn ? "জমির বয়স অনুযায়ী দরকারি কাজ মনে রাখুন।" : "Remember useful tasks based on your field's age.",
    steps: bn
      ? [[Sprout, "আজকের দরকারি কাজ দেখুন"], [ClipboardCheck, "শেষ হলে টিক দিন"], [Camera, "অগ্রগতি খাতায় রাখুন"]] as const
      : [[Sprout, "See today's tasks"], [ClipboardCheck, "Tick off completed tasks"], [Camera, "Keep your progress in Khata"]] as const,
    action: bn ? "আজকের কাজ দেখুন" : "See today's tasks",
  }, diary: {
    image: "/alusathi-home-field-record-v2.webp",
    imageWidth: 1122,
    alt: bn ? "জমির খাতায় ছবি ও কাজের নোট রাখছেন একজন কৃষক" : "A farmer keeping photos and field notes in a notebook",
    eyebrow: bn ? "ছবি ও নোট" : "Photos and notes",
    cardTitle: bn ? "জমির খাতা" : "Field Khata",
    title: bn ? "জমির খাতা" : "Field Khata",
    intro: bn ? "ছবি, কাজ আর জমির নোট এক জায়গায় রাখুন।" : "Keep photos, tasks, and observations together.",
    steps: bn
      ? [[Camera, "জমির ছবি রাখুন"], [ClipboardCheck, "কাজ লিখে রাখুন"], [Sprout, "জমির নোট রাখুন"]] as const
      : [[Camera, "Keep your field photos"], [ClipboardCheck, "Record your work"], [Sprout, "Keep field observations"]] as const,
    action: bn ? "জমির খাতা দেখুন" : "Open Field Khata",
  }, photos: {
    image: "/alusathi-home-photo-guide.webp",
    imageWidth: 1536,
    alt: bn ? "আলুর পাতার পরিষ্কার ছবি তুলছেন একজন নারী কৃষক" : "A woman farmer taking a clear photo of a potato leaf",
    eyebrow: bn ? "ছবি থেকে সহায়তা" : "Help from your photos",
    cardTitle: bn ? "ছবি দিয়ে শুরু" : "Start with a photo",
    title: bn ? <>মাঠের খবর থেকে<br /><em>দিনের কাজ।</em></> : <>From your field<br /><em>to your daily plan.</em></>,
    intro: bn ? "একটি ছবি দিয়ে শুরু করুন। জমির তথ্য, করণীয় আর আগের কাজ—একই জায়গায় রাখুন।" : "Begin with a photo. Keep field details, next steps, and past work together.",
    steps,
    action: bn ? "ছবি দিয়ে শুরু করুন" : "Start with a photo",
  } };
  const farmerPanel = farmerContent[farmerPreview];

  const buyerSteps = bn
    ? [
        [Sprout, "পছন্দের আলু খুঁজুন", "জেলা, জাত, পরিমাণ ও প্রস্তুতির তারিখ মিলিয়ে দেখুন।"],
        [Scale, "পছন্দের লট তুলনা করুন", "আলুর দাম ও আনুমানিক পরিবহন খরচ মিলিয়ে দেখুন।"],
        [Phone, "সরাসরি কৃষকের সঙ্গে কথা বলুন", "দর ও সংগ্রহের বিষয়ে নিজেদের মধ্যে ঠিক করুন।"],
      ] as const
    : [
        [Sprout, "Find the potatoes you need", "Filter by district, variety, quantity, and ready date."],
        [Scale, "Compare your saved lots", "Compare potato prices and estimated transport costs."],
        [Phone, "Speak directly to the farmer", "Agree the price and collection directly with each other."],
      ] as const;

  const buyerContent = {
    overview: {
      image: "/alusathi-home-market.webp",
      imageWidth: 1672,
      alt: bn ? "আলুর বাজারে কৃষক ও ক্রেতা কথা বলছেন" : "A farmer and buyer talking at a potato market",
      title: bn ? <>ভালো আলু।<br /><em>ভেবেচিন্তে কেনা।</em></> : <>Good potatoes.<br /><em>Thoughtful buying.</em></>,
      cardTitle: bn ? "ভেবেচিন্তে কেনা" : "Thoughtful buying",
      eyebrow: bn ? "সরাসরি যোগাযোগ" : "Direct contact",
      intro: bn ? "কৃষক তাঁর আলু দেখান। আপনি তথ্য মিলিয়ে পছন্দ করুন, তারপর কথা বলুন।" : "Farmers show their potatoes. Check the details and choose what you need. Then contact the Farmer.",
      steps: buyerSteps,
      action: bn ? "আলুর লট দেখুন" : "Browse potato lots",
      href: buyerPath,
    },
    news: {
      image: "/alusathi-home-market-news-v2.webp",
      imageWidth: 1122,
      alt: bn ? "ঢাকার পাইকারি আলুর বাজারে ফোন ও ক্যালকুলেটরে খরচের হিসাব করছেন একজন ব্যবসায়ী" : "A trader calculating buying and transport costs at a Dhaka wholesale potato market",
      title: bn ? "বাজারের খবর" : "Market Insights",
      cardTitle: bn ? "বাজারের খবর" : "Market Insights",
      eyebrow: bn ? "দর ও খরচের হিসাব" : "Prices and costs",
      intro: bn ? "আলুর দর, পরিবহন খরচ আর লাভ–লোকসানের হিসাব মিলিয়ে দেখুন।" : "Check potato prices, transport costs, and estimated profit or loss.",
      steps: bn
        ? [[Scale, "আলুর দর দেখুন", "কেনার আগে বাজারের দর মিলিয়ে দেখুন।"], [ClipboardCheck, "অন্যান্য খরচ যোগ করুন", "পরিবহন ও অন্যান্য খরচ হিসাবে রাখুন।"], [Sprout, "লাভ–লোকসান হিসাব করুন", "নিজের তথ্য দিয়ে আনুমানিক হিসাব দেখুন।"]] as const
        : [[Scale, "Check potato prices", "Check market prices before buying."], [ClipboardCheck, "Include other costs", "Account for transport and other expenses."], [Sprout, "Estimate profit or loss", "Calculate an estimate using your own figures."]] as const,
      action: bn ? "বাজারের খবর দেখুন" : "View Market Insights",
      href: `${buyerPath}#buyer-plan`,
    },
    find: {
      image: "/alusathi-home-find-potatoes-v2.webp",
      imageWidth: 1122,
      alt: bn ? "ঢাকার পাইকারি বাজারে ফোনের লটের তথ্যের সঙ্গে দুই জাতের আলু তুলনা করছেন একজন ক্রেতা" : "A buyer comparing two potato varieties with phone listings at a Dhaka wholesale market",
      title: bn ? "আলু খুঁজুন" : "Find potatoes",
      cardTitle: bn ? "আলু খুঁজুন" : "Find potatoes",
      eyebrow: bn ? "পছন্দের আলুর লট" : "Find your lot",
      intro: bn ? "জেলা, জাত, পরিমাণ আর দর মিলিয়ে পছন্দের আলু খুঁজুন।" : "Find potatoes by district, variety, quantity, and price.",
      steps: buyerSteps,
      action: bn ? "আলু খুঁজুন" : "Find potatoes",
      href: buyerPath,
    },
  };
  const buyerPanel = buyerContent[buyerPanels.active];

  return (
    <div className={`public-landing ${bn ? "font-bangla" : ""}`} data-home-theme={theme}>
      <a href="#main-content" className="skip-link">{bn ? "মূল অংশে যান" : "Skip to content"}</a>
      <header className="public-header">
        <a href="/" className="public-brand" aria-label={bn ? "আলুসাথীর মূল পাতা" : "AluSathi home"}>
          <span className="brand-mark"><Leaf size={22} /></span>
          <span><strong>আলুসাথী</strong><small>{bn ? "আলু চাষ থেকে বিক্রি, প্রতিটি ধাপে আলুসাথী" : "From field to market"}</small></span>
        </a>
        <nav className="public-nav" aria-label={bn ? "মূল নেভিগেশন" : "Main navigation"}>
          <Link to="/farmer#photos" onClick={() => setDemo(true)}>{bn ? "কৃষকের জন্য" : "For farmers"}</Link>
          <a href={buyerPath} onClick={enterBuyerPage}>{bn ? "ক্রেতাদের জন্য" : "For buyers"}</a>
          <a href={`${buyerPath}?preview=public`}>{bn ? "আলু কিনুন" : "Find potatoes"}</a>
        </nav>
        <div className="public-header-actions">
          <Link className="header-start home-login" to="/auth">{bn ? "লগইন" : "Log in"}</Link>
          <details className="home-palette">
            <summary aria-label={bn ? "রং বেছে নিন" : "Choose homepage colours"}><Palette size={18} /><span>{bn ? "রং" : "Colours"}</span></summary>
            <div className="home-palette-panel">
              <p>{bn ? "রং বেছে নিন" : "Choose a colour"}</p>
              <div className="home-palette-options">
                {homeThemes.map(item => <button key={item.id} type="button" aria-pressed={theme === item.id} onClick={() => chooseTheme(item.id)}><span style={{ backgroundColor: item.color }} aria-hidden="true" />{bn ? item.bn : item.name}</button>)}
              </div>
              <button type="button" className="home-palette-reset" onClick={() => chooseTheme("river")}>{bn ? "আগের রং ফিরিয়ে আনুন" : "Reset to original"}</button>
            </div>
          </details>
          <button className="public-language" onClick={() => setLanguage(bn ? "en" : "bn")} aria-label={bn ? "ইংরেজি ভাষা দেখুন" : "Show Bangla"}>
            <Globe2 size={18} />{bn ? "EN" : "বাংলা"}
          </button>
        </div>
      </header>

      <main id="main-content">
        <section className="public-hero" aria-labelledby="home-title">
          <svg className="home-botanical-detail" viewBox="0 0 200 200" fill="none" aria-hidden="true"><path d="M15 190C40 145 75 110 161 19M62 129C18 132 24 83 62 129ZM85 101C63 65 102 47 85 101ZM110 74C139 82 166 55 110 74ZM137 45C120 20 151 1 137 45Z" stroke="currentColor" strokeWidth="1.3" /></svg>
          <div className="hero-content">
            <p className="home-eyebrow"><span />{bn ? "বাংলার মাটি, বাংলার মানুষ" : "For growers in Bangladesh"}</p>
            <h1 id="home-title">{bn ? <><span>মাটির মানুষের</span>{" "}<em>পাশে।</em></> : <><span>Practical help for</span>{" "}<em>potato farmers.</em></>}</h1>
            <p className="hero-description">{bn ? "ছবিতে সমস্যা বুঝুন, দিনের কাজ গুছিয়ে নিন, খাতায় রাখুন জমির খবর। আলু বিক্রির সময় সরাসরি যুক্ত হোন ক্রেতার সঙ্গে।" : "See what’s visible in your potato photo and what to check next. Plan your daily tasks and keep field notes in Khata. Find buyers when you’re ready to sell."}</p>
            <div className="hero-actions" id="roles">
              <Link className="button-primary hero-role-card" to="/farmer#photos" onClick={() => setDemo(true)} aria-label={bn ? "আমি কৃষক" : "I’m a farmer"} aria-describedby="farmer-role-help">
                <span className="role-card-icon"><Sprout size={23} /></span>
                <span className="role-card-copy"><strong>{bn ? "আমি কৃষক" : "I’m a farmer"}</strong><small id="farmer-role-help">{bn ? "জমির যত্ন ও আলুর তথ্য" : "Field care and potato listings"}</small></span>
                <ArrowRight size={19} />
              </Link>
              <a className="button-secondary hero-role-card" href={buyerPath} onClick={enterBuyerPage} aria-label={bn ? "আমি ক্রেতা" : "I’m a buyer"} aria-describedby="buyer-role-help">
                <span className="role-card-icon"><UsersRound size={23} /></span>
                <span className="role-card-copy"><strong>{bn ? "আমি ক্রেতা" : "I’m a buyer"}</strong><small id="buyer-role-help">{bn ? "আলু খুঁজুন, কৃষকের সঙ্গে কথা বলুন" : "Find potatoes, contact farmers"}</small></span>
                <ArrowRight size={19} />
              </a>
            </div>
          </div>
          <div className="home-growth-panel">
            <p className="home-growth-caption"><Sprout size={17} aria-hidden="true" />{bn ? "বীজ থেকে নতুন আলু" : "FROM SEED TO NEW POTATOES"}</p>
            <PotatoLifeCycle compact showExploreLink={false} />
          </div>
        </section>

        <section className="journey-band trade-bridge" aria-label={bn ? "কৃষক ও ক্রেতার যাত্রা" : "Farmer and buyer journey"}>
          <span><Camera size={20} aria-hidden="true" />{bn ? "ছবি থেকে সহায়তা" : "Help from your photos"}</span>
          <span><ClipboardCheck size={20} aria-hidden="true" />{bn ? "দিনের কাজ ও জমির খাতা" : "Daily tasks and field records"}</span>
          <span><UsersRound size={20} aria-hidden="true" />{bn ? "কৃষক–ক্রেতার সরাসরি যোগাযোগ" : "Farmers and buyers, connected"}</span>
        </section>

        <section className="home-audience home-audience-farmer" aria-labelledby="farmer-section-title">
          <header className="home-audience-heading">
            <h2 id="farmer-section-title"><Sprout size={24} aria-hidden="true" />{bn ? "কৃষকের জন্য" : "For farmers"}</h2>
            <p>{bn ? "জমির যত্ন, দিনের কাজ, বাজারে নিজের আলু।" : "Care for your field. Plan your day. List your potatoes for sale."}</p>
          </header>
        <section className="workflow-section" id="how-it-works" aria-labelledby="workflow-title">
          <div className="workflow-art-wrap" data-preview={farmerPreview}>
            <img src={farmerPanel.image} srcSet={homeImageSources(farmerPanel.image, farmerPanel.imageWidth)} sizes={`(max-width: 760px) calc(100vw - 48px), ${farmerPanel.imageWidth}px`} alt={farmerPanel.alt} loading="lazy" />
            <span className="art-stamp"><Camera size={19} />{farmerPanel.action}</span>
          </div>
          <div className="workflow-copy">
            <h3 id="workflow-title" tabIndex={-1}>{farmerPanel.title}</h3>
            <p className="section-intro">{farmerPanel.intro}</p>
            <ol className="workflow-steps">
              {farmerPanel.steps.map(([Icon, title], index) => <li key={title}>
                <span className="step-icon"><Icon size={21} /></span>
                <span className="step-index">{bn ? ["১", "২", "৩"][index] : index + 1}</span>
                <span className="step-copy"><strong>{title}</strong></span>
              </li>)}
            </ol>
            <Link className="button-primary business-cta" to={`/farmer#${farmerPreview}`} onClick={() => setDemo(true)}>{farmerPanel.action}<ArrowRight size={18} /></Link>
          </div>
        </section>

        <section className="farmer-tools" id="farmer" aria-label={bn ? "কৃষকের সহায়তা" : "Farmer tools"}>
          {farmerPanels.cards.map(preview => {
            const card = farmerContent[preview];
            return <button key={preview} type="button" className="tool-card" aria-controls="how-it-works" onClick={() => showFarmerPreview(preview)}>
              <img src={card.image} srcSet={homeImageSources(card.image, card.imageWidth)} sizes={`(max-width: 760px) 100px, ${card.imageWidth}px`} alt="" loading="lazy" />
              <span className="tool-copy"><small>{card.eyebrow}</small><strong>{card.cardTitle}</strong><span>{card.intro}</span></span>
              <span className="tool-arrow"><ArrowRight /></span>
            </button>;
          })}
        </section>

        </section>
        <section className="home-audience home-audience-buyer" aria-labelledby="buyer-section-title">
          <header className="home-audience-heading">
            <h2 id="buyer-section-title"><UsersRound size={24} aria-hidden="true" />{bn ? "ক্রেতার জন্য" : "For buyers"}</h2>
            <p>{bn ? "আলু দেখুন, তুলনা করুন, কৃষকের সঙ্গে কথা বলুন।" : "Discover potatoes. Compare lots. Talk to the farmer."}</p>
          </header>
        <section className="business-section" id="business" aria-labelledby="business-title">
          <div className="business-copy">
            <h3 id="business-title" tabIndex={-1}>{buyerPanel.title}</h3>
            <p className="section-intro">{buyerPanel.intro}</p>
            <ol className="workflow-steps buyer-steps">
              {buyerPanel.steps.map(([Icon, title, detail], index) => <li key={title}>
                <span className="step-icon"><Icon size={21} /></span>
                <span className="step-index">{bn ? ["১", "২", "৩"][index] : index + 1}</span>
                <span className="step-copy"><strong>{title}</strong><small>{detail}</small></span>
              </li>)}
            </ol>
            <a className="button-primary business-cta" href={buyerPanel.href} onClick={enterBuyerPage}>{buyerPanel.action}<ArrowRight size={19} /></a>
          </div>
          <div className="business-art-wrap" data-preview={buyerPanels.active}>
            <img src={buyerPanel.image} srcSet={homeImageSources(buyerPanel.image, buyerPanel.imageWidth)} sizes={`(max-width: 760px) calc(100vw - 48px), ${buyerPanel.imageWidth}px`} alt={buyerPanel.alt} loading="lazy" />
            <span className="trade-stamp"><UsersRound size={18} />{bn ? "পরিচয় থেকে সম্পর্ক" : "From introductions to relationships"}</span>
          </div>
        </section>
          <section className="farmer-tools buyer-tools" aria-label={bn ? "ক্রেতার সহায়তা" : "Buyer tools"}>
          {buyerPanels.cards.map(preview => {
            const card = buyerContent[preview];
            return <button key={preview} type="button" className="tool-card" aria-controls="business" onClick={() => showBuyerPreview(preview)}>
              <img src={card.image} srcSet={homeImageSources(card.image, card.imageWidth)} sizes={`(max-width: 760px) 100px, ${card.imageWidth}px`} alt="" loading="lazy" />
              <span className="tool-copy"><small>{card.eyebrow}</small><strong>{card.cardTitle}</strong><span>{card.intro}</span></span>
              <span className="tool-arrow"><ArrowRight /></span>
            </button>;
          })}
        </section>
        <p className="home-connection-note"><UsersRound size={19} aria-hidden="true" /><span>{bn ? "আলুসাথীর বাজার পরিচয় ও যোগাযোগের সেতু। কেনাবেচা ও টাকা লেনদেন কৃষক–ক্রেতা নিজেদের মধ্যে করেন, আলুসাথীর মাধ্যমে নয়।" : "AluSathi helps Farmers and Buyers contact each other. They arrange sales and payments directly, outside AluSathi."}</span></p>
        </section>
      </main>


    </div>
  );
}
