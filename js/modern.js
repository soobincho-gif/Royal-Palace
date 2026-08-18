(function () {
  "use strict";

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
  const i18n = window.GBG_I18N || { meta: {}, dictionaries: {}, routes: {}, details: {} };
  const supportedLanguages = ["ko", "en", "es", "zh", "ja"];
  const languageCodes = { ko: "KO", en: "EN", es: "ES", zh: "ZH", ja: "JA" };
  const languagePicker = $("[data-language-picker]");
  const languageTrigger = $("[data-language-trigger]");
  const languageMenu = $("[data-language-menu]");
  const languageCurrent = $("[data-language-current]");
  const languageOptions = $$('[data-language-option]');
  const mobileLanguageOptions = $$('[data-mobile-language-option]');
  let currentLanguage = "ko";

  const originalTextNodes = [];
  const textWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || ["SCRIPT", "STYLE", "OPTION"].includes(parent.tagName) || !node.nodeValue.trim()) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  while (textWalker.nextNode()) {
    originalTextNodes.push({ node: textWalker.currentNode, value: textWalker.currentNode.nodeValue });
  }

  const originalAttributes = [];
  $$('[aria-label], [alt], [title]').forEach((element) => {
    ["aria-label", "alt", "title"].forEach((name) => {
      if (element.hasAttribute(name)) originalAttributes.push({ element, name, value: element.getAttribute(name) });
    });
  });

  function translate(value, language = currentLanguage) {
    if (language === "ko") return value;
    const dictionary = i18n.dictionaries[language] || {};
    return Object.prototype.hasOwnProperty.call(dictionary, value) ? dictionary[value] : value;
  }

  function applyStaticTranslations(language) {
    originalTextNodes.forEach(({ node, value }) => {
      if (!node.isConnected) return;
      const key = value.trim();
      const translated = translate(key, language);
      node.nodeValue = value.replace(key, translated);
    });
    originalAttributes.forEach(({ element, name, value }) => {
      if (element.isConnected) element.setAttribute(name, translate(value, language));
    });
  }

  function preferredLanguage() {
    let stored = "";
    try { stored = window.localStorage.getItem("gyeongbokgung-language") || ""; } catch (error) { stored = ""; }
    if (supportedLanguages.includes(stored)) return stored;
    const browserLanguage = (navigator.language || "ko").toLowerCase();
    return supportedLanguages.find((language) => browserLanguage.startsWith(language)) || "ko";
  }

  function setLanguageMenu(open, focusSelected = false) {
    if (!languagePicker || !languageTrigger || !languageMenu) return;
    languagePicker.classList.toggle("is-open", open);
    languageTrigger.setAttribute("aria-expanded", String(open));
    languageMenu.hidden = !open;
    if (open && focusSelected) {
      const selected = languageOptions.find((option) => option.getAttribute("aria-selected") === "true") || languageOptions[0];
      if (selected) selected.focus();
    }
  }

  function moveLanguageFocus(offset) {
    const activeIndex = languageOptions.indexOf(document.activeElement);
    const selectedIndex = languageOptions.findIndex((option) => option.getAttribute("aria-selected") === "true");
    const start = activeIndex >= 0 ? activeIndex : Math.max(0, selectedIndex);
    const next = (start + offset + languageOptions.length) % languageOptions.length;
    languageOptions[next]?.focus();
  }

  const header = $("[data-header]");
  const menuButton = $(".menu-button");
  const mobileMenu = $(".mobile-menu");

  function closeMenu() {
    if (!menuButton || !mobileMenu) return;
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", translate("메뉴 열기"));
    mobileMenu.classList.remove("is-open");
    header.classList.remove("menu-active");
    document.body.classList.remove("menu-open");
  }

  if (menuButton && mobileMenu) {
    menuButton.addEventListener("click", () => {
      const opening = menuButton.getAttribute("aria-expanded") !== "true";
      menuButton.setAttribute("aria-expanded", String(opening));
      menuButton.setAttribute("aria-label", translate(opening ? "메뉴 닫기" : "메뉴 열기"));
      mobileMenu.classList.toggle("is-open", opening);
      header.classList.toggle("menu-active", opening);
      document.body.classList.toggle("menu-open", opening);
    });
    $$("a", mobileMenu).forEach((link) => link.addEventListener("click", closeMenu));
  }

  function updateHeader() {
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 36);
  }
  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });

  function seoulNow() {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date());
    return parts.reduce((result, part) => {
      if (part.type !== "literal") result[part.type] = part.value;
      return result;
    }, {});
  }

  function seasonSchedule(month) {
    if ([1, 2, 11, 12].includes(month)) return { open: "09:00", close: "17:00", last: "16:00" };
    if ([3, 4, 5, 9, 10].includes(month)) return { open: "09:00", close: "18:00", last: "17:00" };
    return { open: "09:00", close: "18:30", last: "17:30" };
  }

  function minutes(time) {
    const [hour, minute] = time.split(":").map(Number);
    return hour * 60 + minute;
  }

  const visitCopy = {
    ko: {
      localTime: "일반관람 · 서울 현지시간", lastEntry: (last) => `입장 마감 ${last} · 화요일 휴궁(공휴일 변동 가능)`,
      tuesday: ["오늘은 정기 휴궁일입니다", "매주 화요일은 휴궁합니다. 공휴일과 겹치는 경우 운영이 달라질 수 있어요.", "화요일 정기 휴궁"],
      before: (s) => [`오늘 ${s.open}에 문을 엽니다`, `입장 마감 ${s.last}, 관람 종료 ${s.close}입니다.`, `${s.open} 개방 예정`],
      open: (s) => ["지금 관람할 수 있습니다", `입장은 ${s.last}까지, 관람은 ${s.close}까지 가능합니다.`, `관람 가능 · ${s.last} 입장 마감`],
      last: (s) => ["오늘 입장은 마감됐습니다", `현재 입장객 관람은 ${s.close}에 종료됩니다.`, "입장 마감"],
      closed: (s) => ["오늘 관람이 종료됐습니다", `다음 개방일 ${s.open}부터 관람할 수 있습니다.`, "오늘 관람 종료"]
    },
    en: {
      localTime: "Daytime admission · Seoul local time", lastEntry: (last) => `Last entry ${last} · Tuesday closure may change on holidays`,
      tuesday: ["The palace is closed today", "Gyeongbokgung closes every Tuesday. Public holidays may change the closure day.", "Closed Tuesday"],
      before: (s) => [`Opens today at ${s.open}`, `Last entry is ${s.last}; the palace closes at ${s.close}.`, `Opens at ${s.open}`],
      open: (s) => ["You can visit now", `Enter by ${s.last} and enjoy the palace until ${s.close}.`, `Open now · Last entry ${s.last}`],
      last: (s) => ["Last entry has passed", `Visitors currently inside may stay until ${s.close}.`, "Entry closed"],
      closed: (s) => ["Today's visit has ended", `The next visiting day opens at ${s.open}.`, "Closed for today"]
    },
    es: {
      localTime: "Visita diurna · Hora local de Seúl", lastEntry: (last) => `Última entrada ${last} · El cierre del martes puede cambiar en festivos`,
      tuesday: ["El palacio está cerrado hoy", "Gyeongbokgung cierra los martes. Los festivos pueden cambiar el día de cierre.", "Cerrado el martes"],
      before: (s) => [`Abre hoy a las ${s.open}`, `Última entrada a las ${s.last}; cierre a las ${s.close}.`, `Abre a las ${s.open}`],
      open: (s) => ["Puedes visitarlo ahora", `Entra antes de las ${s.last} y visita hasta las ${s.close}.`, `Abierto · Última entrada ${s.last}`],
      last: (s) => ["La entrada de hoy ha terminado", `Quienes ya están dentro pueden quedarse hasta las ${s.close}.`, "Entrada cerrada"],
      closed: (s) => ["La visita de hoy ha terminado", `El próximo día de apertura comienza a las ${s.open}.`, "Cerrado por hoy"]
    },
    zh: {
      localTime: "日间参观 · 首尔当地时间", lastEntry: (last) => `停止入场 ${last} · 周二闭宫日遇节假日可能调整`,
      tuesday: ["今日为定期闭宫日", "景福宫每周二闭宫。遇法定节假日时闭宫日可能调整。", "周二闭宫"],
      before: (s) => [`今日 ${s.open} 开放`, `${s.last} 停止入场，${s.close} 结束参观。`, `${s.open} 开放`],
      open: (s) => ["现在可以参观", `${s.last} 前可入场，参观至 ${s.close}。`, `开放中 · ${s.last} 停止入场`],
      last: (s) => ["今日入场已结束", `已入场游客可参观至 ${s.close}。`, "停止入场"],
      closed: (s) => ["今日参观已结束", `下一个开放日 ${s.open} 开始参观。`, "今日已闭宫"]
    },
    ja: {
      localTime: "一般観覧 · ソウル現地時間", lastEntry: (last) => `入場締切 ${last} · 火曜休宮は祝日により変更あり`,
      tuesday: ["本日は定休日です", "景福宮は毎週火曜日が休宮です。祝日の場合は変更されることがあります。", "火曜日は休宮"],
      before: (s) => [`本日は ${s.open} に開門します`, `入場締切は ${s.last}、観覧終了は ${s.close} です。`, `${s.open} 開門予定`],
      open: (s) => ["ただいま観覧できます", `${s.last} まで入場、${s.close} まで観覧できます。`, `観覧可能 · ${s.last} 入場締切`],
      last: (s) => ["本日の入場は締め切りました", `入場済みの方は ${s.close} まで観覧できます。`, "入場締切"],
      closed: (s) => ["本日の観覧は終了しました", `次の開宮日は ${s.open} から観覧できます。`, "本日の観覧終了"]
    }
  };

  function renderVisitStatus() {
    const now = seoulNow();
    const month = Number(now.month);
    const day = Number(now.day);
    const current = Number(now.hour) * 60 + Number(now.minute);
    const schedule = seasonSchedule(month);
    const isTuesday = now.weekday === "Tue";
    const locale = (i18n.meta[currentLanguage] && i18n.meta[currentLanguage].locale) || "ko-KR";
    const label = new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", timeZone: "UTC" })
      .format(new Date(Date.UTC(2020, month - 1, day)));
    const copy = visitCopy[currentLanguage] || visitCopy.ko;

    const todayLabel = $("[data-today-label]");
    const hours = $("[data-hours]");
    const lastEntry = $("[data-last-entry]");
    const banner = $("[data-status-banner]");
    const statusKicker = $("[data-status-kicker]");
    const statusTitle = $("[data-status-title]");
    const statusDetail = $("[data-status-detail]");
    const heroStatus = $("[data-hero-status]");
    const heroStatusBox = $(".hero-status");

    if (todayLabel) todayLabel.textContent = label;
    if (hours) hours.textContent = `${schedule.open} — ${schedule.close}`;
    if (lastEntry) lastEntry.textContent = copy.lastEntry(schedule.last);
    if (statusKicker) statusKicker.textContent = `${label} · ${copy.localTime} ${now.hour}:${now.minute}`;

    let title;
    let detail;
    let hero;
    let closed = false;

    if (isTuesday) {
      [title, detail, hero] = copy.tuesday;
      closed = true;
    } else if (current < minutes(schedule.open)) {
      [title, detail, hero] = copy.before(schedule);
    } else if (current < minutes(schedule.last)) {
      [title, detail, hero] = copy.open(schedule);
    } else if (current < minutes(schedule.close)) {
      [title, detail, hero] = copy.last(schedule);
      closed = true;
    } else {
      [title, detail, hero] = copy.closed(schedule);
      closed = true;
    }

    if (statusTitle) statusTitle.textContent = title;
    if (statusDetail) statusDetail.textContent = detail;
    if (heroStatus) heroStatus.textContent = hero;
    if (banner) banner.classList.toggle("is-closed", closed);
    if (heroStatusBox) heroStatusBox.classList.toggle("is-closed", closed);
  }

  window.setInterval(renderVisitStatus, 60000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) renderVisitStatus();
  });

  const history = $(".history");
  const scenes = $$(".palace-scene");
  const storyEra = $("[data-story-era]");
  const storyBar = $("[data-story-progress]");
  const storyPercent = $("[data-story-percent]");
  let storyTicking = false;

  function renderStory() {
    storyTicking = false;
    if (!history || !scenes.length) return;
    const viewport = window.innerHeight;
    const historyRect = history.getBoundingClientRect();
    const historyScrollable = Math.max(1, history.offsetHeight - viewport);
    const globalProgress = clamp(-historyRect.top / historyScrollable);
    const storyActive = historyRect.top <= viewport * .15 && historyRect.bottom >= viewport * .85;
    history.classList.toggle("is-story-active", storyActive);

    if (storyBar) storyBar.style.height = `${Math.round(globalProgress * 100)}%`;
    if (storyPercent) storyPercent.textContent = String(Math.round(globalProgress * 100)).padStart(2, "0");

    let activeScene = scenes[0];
    let nearest = Infinity;
    scenes.forEach((scene) => {
      const rect = scene.getBoundingClientRect();
      const scrollable = Math.max(1, rect.height - viewport);
      const progress = clamp(-rect.top / scrollable);
      const gait = Math.sin(progress * Math.PI * 18);
      scene.style.setProperty("--p", progress.toFixed(4));
      scene.style.setProperty("--step", gait.toFixed(4));
      scene.style.setProperty("--stride", gait >= 0 ? "1" : "0");
      const distance = Math.abs(rect.top + rect.height / 2 - viewport / 2);
      if (distance < nearest) {
        nearest = distance;
        activeScene = scene;
      }
    });

    if (storyEra && activeScene) storyEra.textContent = translate(activeScene.dataset.era || "");
  }

  function requestStoryRender() {
    if (storyTicking) return;
    storyTicking = true;
    requestAnimationFrame(renderStory);
  }
  renderStory();
  window.addEventListener("scroll", requestStoryRender, { passive: true });
  window.addEventListener("resize", requestStoryRender);

  const routeData = {
    40: {
      label: "40분",
      name: "왕의 길, 핵심 세 곳",
      nameParts: ["왕의 길,", "핵심 세 곳"],
      description: "시간이 짧다면 궁의 중심축만 선명하게 봅니다. 광화문에서 정전까지 곧게 걷고 경회루의 풍경으로 마무리하세요.",
      stops: [
        ["광화문", "궁의 첫 인상"],
        ["근정전", "국가 의식의 중심"],
        ["경회루", "연못 위의 풍경"]
      ]
    },
    90: {
      label: "90분",
      name: "경복궁의 중심과 쉼",
      description: "왕의 공식 공간을 지나 왕실의 생활 공간, 연못 풍경까지 균형 있게 보는 첫 방문 추천 코스입니다.",
      stops: [
        ["광화문", "궁의 첫 인상"],
        ["근정전", "국가 의식의 중심"],
        ["사정전", "왕의 집무 공간"],
        ["강녕전", "왕의 생활 공간"],
        ["교태전", "왕비의 생활 공간"],
        ["경회루", "연못 위의 풍경"],
        ["향원정", "고요한 마무리"]
      ]
    },
    150: {
      label: "2시간+",
      name: "궁의 안쪽까지 천천히",
      description: "중심 전각뿐 아니라 대비전과 북쪽 권역의 조용한 공간까지 이어 걷습니다. 건축과 정원을 오래 보고 싶은 날에 어울립니다.",
      stops: [
        ["광화문", "궁의 첫 인상"],
        ["근정전", "국가 의식의 중심"],
        ["사정전", "왕의 집무 공간"],
        ["강녕전", "왕의 생활 공간"],
        ["교태전", "왕비의 생활 공간"],
        ["자경전", "대비의 공간"],
        ["동궁", "왕세자의 공간"],
        ["경회루", "연못 위의 풍경"],
        ["향원정", "궁 북쪽 정원"],
        ["건청궁", "고종 시대의 흔적"],
        ["집옥재", "왕실의 서재"],
        ["태원전", "왕실의 의례 공간"],
        ["수정전", "개혁 정치의 무대"],
        ["소주방", "왕실의 부엌"]
      ]
    }
  };

  const palaceDetails = [
    {
      name: "광화문", hanja: "光化門", type: "MAIN GATE", image: "images/detail-01-gwanghwamun-premium.webp",
      summary: "궁의 경계에서 조선의 중심축이 시작됩니다.",
      description: "광화문은 경복궁의 남쪽 정문입니다. 높은 석축에 세 개의 홍예문을 내고 그 위에 중층 문루를 세워, 법궁의 정문다운 장중한 위계를 보여줍니다. 문을 지나 흥례문과 근정문을 향해 걸으면 육조거리에서 정전으로 이어지던 조선의 중심축을 몸으로 느낄 수 있습니다.",
      role: "경복궁의 정문", point: "석축·중층 문루"
    },
    {
      name: "근정전", hanja: "勤政殿", type: "THRONE HALL", image: "images/detail-02-geunjeongjeon-premium.webp",
      summary: "나라의 가장 큰 의식이 열리던 경복궁의 중심입니다.",
      description: "근정전은 왕의 즉위식, 문무백관의 조회, 외국 사신 접견처럼 국가의 중요한 의례가 열리던 정전입니다. 넓은 월대와 품계석이 놓인 조정, 겹겹의 지붕과 단청이 한데 어우러져 조선 왕실 건축의 엄격한 질서와 상징성을 보여줍니다.",
      role: "국가 의례의 정전", point: "월대·품계석·어좌"
    },
    {
      name: "사정전", hanja: "思政殿", type: "ROYAL OFFICE", image: "images/detail-03-sajeongjeon-premium.webp",
      summary: "왕이 신하들과 일상을 논의하던 업무 공간입니다.",
      description: "사정전은 왕이 정무를 보던 편전의 중심 건물입니다. 좌우의 만춘전과 천추전이 함께 편전 영역을 이루며, 근정전의 큰 의례와 달리 경연과 보고, 정책 논의 같은 일상적인 국정 운영이 이곳에서 이루어졌습니다.",
      role: "왕의 편전", point: "만춘전·천추전"
    },
    {
      name: "강녕전", hanja: "康寧殿", type: "KING'S QUARTERS", image: "images/detail-04-gangnyeongjeon-premium.webp",
      summary: "공적인 왕이 일상으로 돌아오는 침전입니다.",
      description: "강녕전은 왕의 침전이자 생활 공간입니다. 왕은 이곳에서 휴식하고 일상을 보냈으며, 필요할 때는 가까운 신하를 불러 정사를 논하기도 했습니다. 정전과 편전을 지나 강녕전에 이르면 궁궐의 공간이 공적 영역에서 사적 영역으로 바뀌는 흐름이 선명하게 드러납니다.",
      role: "왕의 침전", point: "공적·사적 영역의 경계"
    },
    {
      name: "교태전", hanja: "交泰殿", type: "QUEEN'S QUARTERS", image: "images/detail-05-gyotaejeon-premium.webp",
      summary: "왕비의 생활과 궁중 살림이 이어지던 공간입니다.",
      description: "교태전은 왕비의 침전입니다. 이름에는 하늘과 땅의 기운이 조화롭게 만난다는 뜻이 담겨 있습니다. 뒤편의 아미산 굴뚝과 화계는 궁궐 안에서도 섬세한 장식과 계절의 변화를 함께 볼 수 있는 대표적인 후원 공간입니다.",
      role: "왕비의 침전", point: "아미산 화계·굴뚝"
    },
    {
      name: "자경전", hanja: "慈慶殿", type: "QUEEN DOWAGER", image: "images/detail-06-jagyeongjeon-premium.webp",
      summary: "대비를 위해 마련한 고요하고 품위 있는 생활 공간입니다.",
      description: "자경전은 고종 때 대왕대비를 위해 지은 전각입니다. 왕실의 가장 어른이 생활하던 곳답게 독립적인 영역을 이루며, 십장생 굴뚝과 꽃담에는 장수와 평안을 기원하는 무늬가 정교하게 새겨져 있습니다.",
      role: "대비의 생활 공간", point: "십장생 굴뚝·꽃담"
    },
    {
      name: "동궁", hanja: "東宮", type: "CROWN PRINCE", image: "images/detail-07-donggung-premium.webp",
      summary: "다음 왕을 준비하던 왕세자의 생활과 교육 공간입니다.",
      description: "동궁은 왕세자와 세자빈이 생활하고 왕세자의 교육이 이루어지던 영역입니다. 자선당과 비현각을 중심으로 교육을 담당한 세자시강원과 호위를 맡은 세자익위사 관련 시설이 가까이 자리했습니다.",
      role: "왕세자의 궁", point: "자선당·비현각"
    },
    {
      name: "향원정", hanja: "香遠亭", type: "REAR GARDEN", image: "images/map-popup-08.webp",
      summary: "향기가 멀리 퍼지듯, 궁의 시간이 잔잔해지는 곳입니다.",
      description: "향원정은 향원지 가운데 세운 육각형 정자입니다. 왕과 왕실 가족이 휴식을 즐기던 후원에 자리하며, 물과 나무, 정자가 어우러진 경복궁 북쪽의 대표적인 풍경을 만듭니다. 계절과 빛에 따라 인상이 크게 달라지는 곳입니다.",
      role: "왕실의 휴식 공간", point: "향원지·육각 정자"
    },
    {
      name: "건청궁", hanja: "乾淸宮", type: "ROYAL RESIDENCE", image: "images/detail-09-geoncheonggung-premium.webp",
      summary: "고종과 명성황후의 생활, 근대사의 비극이 겹친 장소입니다.",
      description: "건청궁은 1873년에 경복궁 북쪽 후원에 조성된 별도의 궁궐 영역입니다. 고종과 명성황후가 생활했으며, 1895년 을미사변이 일어난 비극의 현장이기도 합니다. 철거되었던 건물은 자료와 발굴 조사를 바탕으로 복원되었습니다.",
      role: "고종 부부의 거처", point: "장안당·곤녕합"
    },
    {
      name: "집옥재", hanja: "集玉齋", type: "ROYAL LIBRARY", image: "images/detail-10-jibokjae-premium.webp",
      summary: "새로운 지식과 바깥세계를 마주하던 왕실의 서재입니다.",
      description: "집옥재는 고종이 서재와 외국 사신 접견 공간으로 사용한 건물입니다. 벽돌 벽과 청나라 건축의 영향을 받은 장식이 전통 궁궐 전각과 다른 인상을 줍니다. 팔우정, 협길당과 나란히 서 있어 후기 왕실 건축의 변화도 함께 볼 수 있습니다.",
      role: "고종의 서재", point: "벽돌 장식·팔우정"
    },
    {
      name: "태원전", hanja: "泰元殿", type: "ROYAL RITES", image: "images/map-popup-11.webp",
      summary: "왕실의 죽음과 기억을 엄숙하게 모시던 의례 공간입니다.",
      description: "태원전은 왕실 의례를 위한 전각입니다. 처음에는 임금의 초상을 모시는 진전으로 사용되었고, 이후 왕이나 왕비가 세상을 떠났을 때 관과 신주를 모시는 빈전과 혼전의 역할도 했습니다. 궁궐의 일상과 다른 엄숙한 질서가 담긴 공간입니다.",
      role: "빈전·혼전", point: "왕실 상장례"
    },
    {
      name: "경회루", hanja: "慶會樓", type: "BANQUET PAVILION", image: "images/map-popup-12.webp",
      summary: "연못 위에서 나라의 경사와 손님을 맞이하던 누각입니다.",
      description: "경회루는 큰 연회를 열거나 외국 사신을 접대하던 누각입니다. 넓은 연못 속 돌기둥 위에 2층 건물을 세워 웅장하면서도 물 위에 떠 있는 듯한 인상을 줍니다. 누각과 섬, 북악산이 한 화면에 겹치는 경복궁의 대표적인 조망 지점입니다.",
      role: "왕실 연회 공간", point: "연못·돌기둥·누각"
    },
    {
      name: "수정전", hanja: "修政殿", type: "STATE COUNCIL", image: "images/map-popup-13.webp",
      summary: "학문과 개혁 정치의 기억이 이어지는 전각입니다.",
      description: "수정전은 경복궁 중건 때 다시 세워져 편전과 관청으로 사용되었습니다. 갑오개혁기에는 개혁 정책을 논의하던 관청이 자리하기도 했습니다. 주변 행각은 사라지고 현재는 본전이 남아 넓은 마당과 함께 단정한 풍경을 이룹니다.",
      role: "편전·관청", point: "갑오개혁기의 흔적"
    },
    {
      name: "소주방", hanja: "燒廚房", type: "ROYAL KITCHEN", image: "images/detail-14-sojubang-premium.webp",
      summary: "왕의 수라와 궁중 잔치 음식이 만들어지던 부엌입니다.",
      description: "소주방은 왕실의 음식을 준비하던 궁중 부엌 영역입니다. 왕의 일상 식사를 맡은 내소주방, 잔치와 의례 음식을 준비한 외소주방, 다식과 죽 같은 간식을 마련한 생물방으로 기능이 나뉘었습니다. 궁중의 일상을 가장 생생하게 상상할 수 있는 공간입니다.",
      role: "궁중 부엌", point: "내소주방·외소주방·생물방"
    }
  ];

  const routeUi = {
    ko: { suffix: "동선", exploreAll: "전체 전각 14", showRoute: "추천 동선 보기", detail: "상세 보기" },
    en: { suffix: "route", exploreAll: "Explore all 14", showRoute: "Show route", detail: "details" },
    es: { suffix: "de ruta", exploreAll: "Explorar los 14", showRoute: "Mostrar ruta", detail: "detalles" },
    zh: { suffix: "路线", exploreAll: "探索全部14处", showRoute: "显示推荐路线", detail: "详情" },
    ja: { suffix: "ルート", exploreAll: "全14か所を見る", showRoute: "おすすめルート", detail: "詳細" }
  };

  const guideSchedules = {
    ko: { language: "한국어 정규 해설", times: "월·수·목 7회 · 금–일 확대 운영", note: "흥례문 안쪽 안내실 앞 · 출발 전 공식 시간 확인" },
    en: { language: "English guided tours", times: "Mon, Wed–Sun · 11:00 · 13:30 · 15:30", note: "Meet inside Heungnyemun · Confirm official times before leaving" },
    es: { language: "Visitas guiadas en español", times: "Viernes y sábado · 10:30 · 15:00", note: "Encuentro dentro de Heungnyemun · Confirma el horario oficial" },
    zh: { language: "中文定时讲解", times: "周一、周三至周日 · 10:30 · 15:00", note: "兴礼门内咨询处前集合 · 出发前确认官方时间" },
    ja: { language: "日本語定時ガイド", times: "月・水〜日 · 10:00 · 14:30", note: "興礼門内の案内所前集合 · 出発前に公式時間を確認" }
  };

  function renderGuideSchedule() {
    const schedule = guideSchedules[currentLanguage] || guideSchedules.ko;
    const language = $("[data-guide-language]");
    const times = $("[data-guide-times]");
    const note = $("[data-guide-note]");
    if (language) language.textContent = schedule.language;
    if (times) times.textContent = schedule.times;
    if (note) note.textContent = schedule.note;
  }

  function localizedRoute(key) {
    return (i18n.routes[currentLanguage] && i18n.routes[currentLanguage][key]) || routeData[key];
  }

  function localizedDetails() {
    const translatedDetails = i18n.details[currentLanguage] || [];
    return palaceDetails.map((detail, index) => ({ ...detail, ...(translatedDetails[index] || {}) }));
  }

  const routeMap = $("[data-route-map]");
  const routeStopsList = $("[data-route-stops]");
  const exploreButton = $("[data-map-explore]");
  const detailPanel = $("#palace-detail");
  const detailClose = $("[data-detail-close]");
  let activeDetailIndex = 0;
  let lastDetailTrigger = null;
  let activeRouteKey = "90";
  try {
    const storedRoute = window.localStorage.getItem("gyeongbokgung-route");
    if (storedRoute && routeData[storedRoute]) activeRouteKey = storedRoute;
  } catch (error) { /* Storage is optional. */ }

  function renderDetail(index) {
    const safeIndex = (index + palaceDetails.length) % palaceDetails.length;
    const detail = localizedDetails()[safeIndex];
    activeDetailIndex = safeIndex;
    if (!detailPanel || !detail) return;

    const image = $("[data-detail-image]", detailPanel);
    const imageNote = $("[data-detail-image-note]", detailPanel);
    const indexLabel = $("[data-detail-index]", detailPanel);
    const hanja = $("[data-detail-hanja]", detailPanel);
    const title = $("[data-detail-title]", detailPanel);
    const summary = $("[data-detail-summary]", detailPanel);
    const description = $("[data-detail-description]", detailPanel);
    const role = $("[data-detail-role]", detailPanel);
    const point = $("[data-detail-point]", detailPanel);
    const count = $("[data-detail-count]", detailPanel);

    if (image) { image.src = detail.image; image.alt = detail.name; }
    if (imageNote) imageNote.hidden = !detail.image.includes("-premium");
    if (indexLabel) indexLabel.textContent = `${String(safeIndex + 1).padStart(2, "0")} · ${detail.type}`;
    if (hanja) hanja.textContent = detail.hanja;
    if (title) title.textContent = detail.name;
    if (summary) summary.textContent = detail.summary;
    if (description) description.textContent = detail.description;
    if (role) role.textContent = detail.role;
    if (point) point.textContent = detail.point;
    if (count) count.textContent = `${String(safeIndex + 1).padStart(2, "0")} / ${palaceDetails.length}`;
  }

  function openDetail(stopName, trigger) {
    const index = palaceDetails.findIndex((detail) => detail.name === stopName);
    if (index < 0 || !detailPanel) return;
    lastDetailTrigger = trigger || document.activeElement;
    renderDetail(index);
    setCurrentStop(stopName);
    detailPanel.classList.add("is-open");
    detailPanel.setAttribute("aria-hidden", "false");
    detailPanel.setAttribute("aria-modal", String(window.matchMedia("(max-width: 760px)").matches));
    document.body.classList.add("detail-open");
    if (detailClose) detailClose.focus({ preventScroll: true });
  }

  function closeDetail(restoreFocus = true) {
    if (!detailPanel) return;
    detailPanel.classList.remove("is-open");
    detailPanel.setAttribute("aria-hidden", "true");
    detailPanel.setAttribute("aria-modal", "false");
    document.body.classList.remove("detail-open");
    if (restoreFocus && lastDetailTrigger && typeof lastDetailTrigger.focus === "function") {
      lastDetailTrigger.focus({ preventScroll: true });
    }
  }

  function setCurrentStop(stopName) {
    $$("[data-map-stop]").forEach((marker) => {
      marker.classList.toggle("is-current", marker.dataset.mapStop === stopName);
    });
    $$("[data-stop-name]").forEach((button) => {
      const row = button.closest("li");
      if (row) row.classList.toggle("is-current", button.dataset.stopName === stopName);
    });
  }

  function renderRoute(key) {
    const canonical = routeData[key];
    const data = localizedRoute(key);
    const ui = routeUi[currentLanguage] || routeUi.ko;
    if (!canonical || !data) return;
    activeRouteKey = String(key);
    $$("[data-route]").forEach((button) => {
      const selected = button.dataset.route === activeRouteKey;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    const time = $("[data-route-time]");
    const name = $("[data-route-name]");
    const description = $("[data-route-desc]");
    const stops = $("[data-route-stops]");
    if (time) time.textContent = data.label;
    if (name) {
      const nameParts = Array.isArray(data.nameParts) && data.nameParts.length ? data.nameParts : [data.name];
      const fragment = document.createDocumentFragment();
      nameParts.forEach((part, index) => {
        const span = document.createElement("span");
        span.className = "route-name-part";
        span.textContent = part;
        if (index) fragment.appendChild(document.createTextNode(" "));
        fragment.appendChild(span);
      });
      name.replaceChildren(fragment);
    }
    if (description) description.textContent = data.description;
    if (stops) {
      stops.innerHTML = data.stops.map((stop, index) => `
        <li><button type="button" data-stop-name="${canonical.stops[index][0]}"><span>${String(index + 1).padStart(2, "0")}</span><strong>${stop[0]}</strong><small>${stop[1]}</small></button></li>
      `).join("");
    }

    if (routeMap) {
      routeMap.dataset.mapRoute = key;
      const routeLabel = $("[data-map-route-label]", routeMap);
      if (routeLabel) routeLabel.textContent = `${data.label} ${ui.suffix}`;

      const stopNames = canonical.stops.map((stop) => stop[0]);
      const detailLabels = localizedDetails();
      $$("[data-map-stop]", routeMap).forEach((marker, index) => {
        const stopIndex = stopNames.indexOf(marker.dataset.mapStop);
        marker.classList.toggle("is-route-stop", stopIndex >= 0);
        marker.classList.remove("is-current");
        if (detailLabels[index]) {
          marker.dataset.label = detailLabels[index].name;
          marker.setAttribute("aria-label", `${detailLabels[index].name} ${ui.detail}`);
        }
      });

      routeMap.classList.remove("is-exploring");
      if (exploreButton) {
        exploreButton.setAttribute("aria-pressed", "false");
        exploreButton.textContent = ui.exploreAll;
      }

      $$("[data-route-path]", routeMap).forEach((path) => path.classList.remove("is-active"));
      const activePath = $(`[data-route-path="${key}"]`, routeMap);
      if (activePath) requestAnimationFrame(() => activePath.classList.add("is-active"));
    }

    setCurrentStop(canonical.stops[0][0]);
  }

  $$("[data-route]").forEach((button) => {
    button.addEventListener("click", () => {
      closeDetail(false);
      renderRoute(button.dataset.route);
      try { window.localStorage.setItem("gyeongbokgung-route", button.dataset.route); } catch (error) { /* Storage is optional. */ }
    });
  });

  if (routeMap) {
    routeMap.addEventListener("click", (event) => {
      const marker = event.target.closest("[data-map-stop]");
      if (marker) openDetail(marker.dataset.mapStop, marker);
    });
  }

  if (routeStopsList) {
    routeStopsList.addEventListener("click", (event) => {
      const stopButton = event.target.closest("[data-stop-name]");
      if (stopButton) openDetail(stopButton.dataset.stopName, stopButton);
    });
  }

  if (exploreButton && routeMap) {
    exploreButton.addEventListener("click", () => {
      const exploring = !routeMap.classList.contains("is-exploring");
      const ui = routeUi[currentLanguage] || routeUi.ko;
      routeMap.classList.toggle("is-exploring", exploring);
      exploreButton.setAttribute("aria-pressed", String(exploring));
      exploreButton.textContent = exploring ? ui.showRoute : ui.exploreAll;
    });
  }

  if (detailClose) detailClose.addEventListener("click", () => closeDetail());
  const detailPrev = $("[data-detail-prev]");
  const detailNext = $("[data-detail-next]");
  if (detailPrev) detailPrev.addEventListener("click", () => { renderDetail(activeDetailIndex - 1); setCurrentStop(palaceDetails[activeDetailIndex].name); });
  if (detailNext) detailNext.addEventListener("click", () => { renderDetail(activeDetailIndex + 1); setCurrentStop(palaceDetails[activeDetailIndex].name); });
  document.addEventListener("keydown", (event) => {
    if (!detailPanel || !detailPanel.classList.contains("is-open")) return;
    if (event.key === "Escape") closeDetail();
    if (event.key === "ArrowLeft") { renderDetail(activeDetailIndex - 1); setCurrentStop(palaceDetails[activeDetailIndex].name); }
    if (event.key === "ArrowRight") { renderDetail(activeDetailIndex + 1); setCurrentStop(palaceDetails[activeDetailIndex].name); }
    if (event.key === "Tab" && window.matchMedia("(max-width: 760px)").matches) {
      const focusable = $$('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])', detailPanel)
        .filter((element) => !element.hidden && element.getClientRects().length);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  function setLanguage(language, persist = true) {
    currentLanguage = supportedLanguages.includes(language) ? language : "ko";
    const localeMeta = i18n.meta[currentLanguage] || i18n.meta.ko || {};

    document.documentElement.lang = localeMeta.htmlLang || currentLanguage;
    document.body.dataset.language = currentLanguage;
    document.title = localeMeta.title || document.title;
    const description = $('meta[name="description"]');
    if (description && localeMeta.description) description.setAttribute("content", localeMeta.description);
    applyStaticTranslations(currentLanguage);

    const activeLanguageOption = languageOptions.find((option) => option.dataset.languageOption === currentLanguage);
    languageOptions.forEach((option) => option.setAttribute("aria-selected", String(option === activeLanguageOption)));
    mobileLanguageOptions.forEach((option) => option.setAttribute("aria-selected", String(option.dataset.mobileLanguageOption === currentLanguage)));
    if (languageCurrent && activeLanguageOption) {
      const languageName = $("strong", activeLanguageOption);
      languageCurrent.textContent = languageCodes[currentLanguage] || currentLanguage.toUpperCase();
      languageTrigger.setAttribute("aria-label", `${translate("언어 선택")}: ${languageName ? languageName.textContent : currentLanguage.toUpperCase()}`);
    }

    const hanbokGuide = $("[data-hanbok-guide]");
    if (hanbokGuide && localeMeta.hanbokGuide) hanbokGuide.href = localeMeta.hanbokGuide;

    renderVisitStatus();
    renderGuideSchedule();
    renderRoute(activeRouteKey);
    if (detailPanel && detailPanel.classList.contains("is-open")) renderDetail(activeDetailIndex);
    renderStory();

    if (persist) {
      try { window.localStorage.setItem("gyeongbokgung-language", currentLanguage); } catch (error) { /* Storage is optional. */ }
    }
  }

  if (languagePicker && languageTrigger && languageMenu && languageOptions.length) {
    languageTrigger.addEventListener("click", () => {
      setLanguageMenu(languageTrigger.getAttribute("aria-expanded") !== "true");
    });

    languageTrigger.addEventListener("keydown", (event) => {
      if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
      event.preventDefault();
      setLanguageMenu(true, true);
      if (event.key === "ArrowUp") moveLanguageFocus(-1);
    });

    languageMenu.addEventListener("click", (event) => {
      const option = event.target.closest("[data-language-option]");
      if (!option) return;
      setLanguage(option.dataset.languageOption);
      setLanguageMenu(false);
      languageTrigger.focus();
    });

    languageMenu.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        moveLanguageFocus(event.key === "ArrowDown" ? 1 : -1);
      } else if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        languageOptions[event.key === "Home" ? 0 : languageOptions.length - 1].focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        setLanguageMenu(false);
        languageTrigger.focus();
      }
    });

    document.addEventListener("click", (event) => {
      if (!languagePicker.contains(event.target)) setLanguageMenu(false);
    });
  }

  mobileLanguageOptions.forEach((option) => {
    option.addEventListener("click", () => {
      setLanguage(option.dataset.mobileLanguageOption);
      closeMenu();
    });
  });

  setLanguage(preferredLanguage(), false);

  const sectionLinks = $$('a[href^="#"]', header).concat($$('a[href^="#"]', $(".mobile-quickbar") || document));
  const trackedSections = ["visit-now", "route", "directions", "hanbok", "programs", "history"]
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  function setActiveSection(id) {
    sectionLinks.forEach((link) => {
      const active = link.getAttribute("href") === `#${id}`;
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  if ("IntersectionObserver" in window && trackedSections.length) {
    const sectionObserver = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible) setActiveSection(visible.target.id);
    }, { rootMargin: "-24% 0px -64% 0px", threshold: [0, .08, .2] });
    trackedSections.forEach((section) => sectionObserver.observe(section));
  }

  const revealItems = $$(".reveal");
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: .12, rootMargin: "0px 0px -7% 0px" });
    revealItems.forEach((item, index) => {
      item.style.transitionDelay = `${Math.min(index % 4, 3) * 70}ms`;
      observer.observe(item);
    });
  } else {
    revealItems.forEach((item) => item.classList.add("is-visible"));
  }
})();
