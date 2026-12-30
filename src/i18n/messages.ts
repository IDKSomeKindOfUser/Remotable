export const LANGS = ["en", "ru"] as const;

export type Lang = (typeof LANGS)[number];

export const LANG_COOKIE = "remotable_lang";

const RU_PLURAL = new Intl.PluralRules("ru");

/** The Russian form of a word for a count: 1 страна, 2 страны, 5 стран. */
export function pluralRu(count: number, one: string, few: string, many: string): string {
  const rule = RU_PLURAL.select(count);
  if (rule === "one") return one;
  if (rule === "few") return few;
  return many;
}

/** Countries named after "из": «Не берут из Кыргызстана». Others are called «вашей страны». */
const RU_FROM: Record<string, string> = {
  AM: "Армении",
  AZ: "Азербайджана",
  BY: "Беларуси",
  GE: "Грузии",
  KG: "Кыргызстана",
  KZ: "Казахстана",
  MD: "Молдовы",
  RU: "России",
  TJ: "Таджикистана",
  TM: "Туркменистана",
  UA: "Украины",
  UZ: "Узбекистана",
};

/** The named skills, and how many more there are. */
const skillNames = (skills: string[], more: number) =>
  `${skills.join(", ")}${more > 0 ? ` +${more}` : ""}`;

/** "en" or "ru", and English for everything else, including "RU". */
export function parseLang(raw: string | undefined): Lang {
  return raw === "ru" ? "ru" : "en";
}

/** The same tree with literal strings widened, so every language fits it. */
type Widen<T> = T extends string
  ? string
  : T extends (...args: infer Args) => string
    ? (...args: Args) => string
    : T extends (...args: never[]) => unknown
      ? T
      : { [Key in keyof T]: Widen<T[Key]> };

const en = {
  footer: {
    title: "Where the jobs come from",
    rest: ", company career pages and the Telegram channels",
    originals: "Every job links to its original posting.",
  },
  meta: {
    description: "Remote tech jobs matched to your stack.",
  },
  page: {
    heroTitle: "Remote tech jobs that fit your stack",
    jobsFrom: (jobs: number, sources: string) => `${jobs} jobs from ${sources}`,
    sourceCount: (count: number) => `${count} sources`,
    searchLabel: "Search by job title or company",
    searchPlaceholder: "Search title or company",
    searchButton: "Search",
    clearSearch: "Clear search",
    /** "12 of 340 jobs"; the counts come in as nodes, so the page can animate them. */
    results: <T>(shown: T, total: T) => [shown, " of ", total, " jobs"],
    sortLabel: "Sort",
    sortNewest: "Newest",
    sortBest: "Best match",
    sortSalary: "Highest salary",
    pagesLabel: "Pages",
    previous: "Previous",
    pageOf: (page: number, pages: number) => `Page ${page} of ${pages}`,
    next: "Next",
    emptyTitle: "No jobs yet",
    emptyText: "Run npm run collect to fill the database.",
    noMatchTitle: "No jobs match",
    noMatchText: "Try clearing the search or the filters.",
    clearFilters: "Clear filters",
  },
  card: {
    fit: "You fit",
    maybe: "Worth a try",
    no: "Not a fit",
    openWhy: (title: string) => `Why this verdict: ${title}`,
    notEligible: (country: string, _code: string) => `${country} not eligible`,
    noSkills: "No skills found",
    missing: (skills: string[], more: number) => `Missing: ${skillNames(skills, more)}`,
    fewCore: "Too few core skills",
    more: (count: number) => `+${count} more`,
    variants: (count: number) => `${count} more ${count === 1 ? "option" : "options"}`,
    via: (source: string) => `via ${source}`,
    viaCompany: "via Company site",
  },
  send: {
    email: "Write an email",
    chat: "Write in Telegram",
    mailHint: "The email opens with the subject only. The letter is copied: paste it in.",
    chatHint: "The letter will be copied. Paste it into the chat.",
    mailToast: "Letter copied. Paste it into the email.",
    chatToast: "Letter copied. Paste it into the chat.",
    error: "Could not copy the letter. Open the vacancy and copy it there.",
    resume: "Attach your resume before sending.",
    question: "Already sent it?",
    yes: "Yes, I applied",
    no: "Not now",
  },
  drawer: {
    back: "Back",
    close: "Close",
    openOn: (source: string) => `Open on ${source}`,
    openOnCompany: "Open on Company site",
    youHave: "You have",
    skillRing: (have: number, total: number) => `${have} of ${total} skills match`,
    skillRingCaption: "skills match",
    missingRequired: "Missing, required",
    missingOptional: "Missing, nice to have",
    location: "Location",
    notEligible: (country: string) => `${country} not eligible`,
    coverLetter: "Cover letter",
    letterText: "Letter text",
    copyLetter: "Copy letter",
    write: "Write",
    apply: "Apply",
    copied: "Copied",
    letterCopied: "Letter copied",
    copyFailed: "Could not copy. Select the text and copy it yourself.",
    letterLoadFailed:
      "Could not load the posting. Check it for special instructions before you send.",
    improve: "Improve with AI",
    improveWarning:
      "Your matched skills, “About you”, country and this posting go to an external AI service (Kilo), which may store them.",
    improving: "Waiting for the AI, up to 40 seconds…",
    improveFailed: "The AI did not help this time. The letter is unchanged.",
  },
  marks: {
    lists: "Job lists",
    views: {
      all: "All",
      later: "Later",
      applied: "Applied",
      hidden: "Hidden",
    },
    actions: {
      applied: "Applied",
      later: "Later",
      hidden: "Hide",
    },
    group: (title: string) => `Your mark: ${title}`,
    appliedOn: (date: string) => `Applied ${date}`,
    backOn: (date: string) => `Back on ${date}`,
    undo: "Undo",
    markedApplied: "Marked as applied",
    hiddenUntil: (date: string) => `Hidden until ${date}`,
    jobHidden: "Job hidden",
    removed: "Mark removed",
    saveFailed: "Your browser did not let us save the mark.",
    showMore: "Show more",
    loadFailed: "Could not load the full cards.",
    gone: "No longer on the site",
    emptyLater: "No postponed jobs.",
    emptyApplied: "No applications yet.",
    emptyHidden: "No hidden jobs.",
  },
  filters: {
    title: "Filters",
    country: "Country",
    verdict: "Verdict",
    fit: "You fit",
    maybe: "Worth a try",
    no: "Not a fit",
    seniority: "Seniority",
    format: "Work format",
    language: "Language",
    allLanguages: "All",
    english: "English",
    russian: "Russian",
    minSalary: "Minimum yearly salary (USD)",
    salaryLow: "The minimum is $1,000 a year",
    salaryNan: "Enter a number, digits only",
    age: "Job age",
    anyAge: "Any",
    ageDays: (days: number) => (days === 1 ? "1 day" : `${days} days`),
    yourSkills: "Your skills",
  },
  skills: {
    title: "Your skills",
    close: "Close",
    remove: (name: string) => `Remove ${name}`,
    empty: "No skills yet. Add them from your resume or one by one.",
    addSkill: "Add a skill",
    placeholder: "e.g. React",
    add: "Add",
    pasteResume: "Paste your resume",
    findSkills: "Find skills",
    uploadPdf: "Upload PDF",
    privacy: "Your resume stays in this browser. Only the skill names are saved.",
    cancel: "Cancel",
    save: "Save skills",
    saved: "Skills saved",
    cta: "Add your skills to see which jobs fit you.",
    editSkills: "Edit skills",
    addSkills: "Add skills",
    notFound: (where: string) => `No known skills found in ${where}.`,
    found: (found: number, added: number, where: string) =>
      `Found ${found === 1 ? "1 skill" : `${found} skills`} in ${where}, ${added} new.`,
    notInList: (name: string) => `"${name}" is not in our skill list.`,
    pdfReading: "Reading the PDF…",
    pdfNoText: "This PDF has no text, it may be a scan. Paste the resume text instead.",
    pdfError: "Could not read this file. Check that it is a PDF.",
    whereEntry: "your entry",
    wherePdf: "the PDF",
    whereText: "the text",
    dropHint: "You can also drop a PDF here.",
    dropHere: "Drop your PDF here",
    pdfNotPdf: "Only PDF files can be read.",
    forCoverLetters: "For cover letters",
    letterName: "Name",
    letterAbout: "About you",
    letterGithub: "GitHub",
    letterPortfolio: "Portfolio",
    detailsVisitor: "Used in cover letters. Kept only on this device.",
    detailsAccount: "Used in cover letters. Stored encrypted with your account.",
  },
  hints: {
    title: "Resume tips",
    intro:
      "Compare your resume with what the job asks for. We show which skills are worth describing better.",
    paste: "Paste resume text",
    upload: "Upload PDF",
    textLabel: "Resume text",
    compare: "Compare",
    privacy: "Your resume stays in your browser.",
    replace: "Use another resume",
    once: {
      title: "Named once",
      explanation: "Name a project and say what you did there.",
    },
    raise: {
      title: "Move higher",
      explanation: "First named near the end. Move it closer to the top of your resume.",
    },
    unmentioned: {
      title: "You have it, your resume does not",
      explanation: "Add an example of your work for each of these.",
    },
    absent: {
      title: "Not in your resume or profile",
      explanation: "Add only what you have really worked with.",
    },
    required: "required",
    optional: "nice to have",
    covered: "Your resume covers every skill in this job.",
  },
  account: {
    signIn: "Sign in",
    signInTitle: "Sign in with GitHub to keep your skills and resume",
    signOut: "Sign out",
    signInFailed: "Could not sign in with GitHub. Please try again.",
    resumeSaved:
      "Your resume is saved to your account, encrypted. Only you can see it. The skills are found in this browser.",
    saveFailed: "Could not save. Sign in again and retry.",
    conflict:
      "Your profile was changed in another tab or on another device. Your edits are still here.",
    overwrite: "Save my version anyway",
    deleteData: "Delete my data",
    deleteConfirm:
      "This deletes your account, skills and saved resume. Your marks on jobs are deleted too. It cannot be undone.",
    deleteYes: "Delete everything",
    deleteNo: "Keep my data",
    deleting: "Deleting…",
    deleted: "Your data is deleted",
    deleteFailed: "Could not delete. Check your connection and try again.",
  },
  topMissing: {
    title: "Skills you are missing",
    hint: "Most common gaps in the jobs shown",
  },
  theme: {
    toggle: "Switch theme",
  },
  lang: {
    label: "Language",
  },
} as const;

export type Messages = Widen<typeof en>;

const ru: Messages = {
  footer: {
    title: "Откуда вакансии",
    rest: ", сайты компаний и Telegram-каналы",
    originals: "Каждая вакансия ведёт на исходное объявление.",
  },
  meta: {
    description: "Удалённая работа в IT под ваш стек.",
  },
  page: {
    heroTitle: "Удалённая работа в IT под ваш стек",
    jobsFrom: (jobs, sources) =>
      `${jobs} ${pluralRu(jobs, "вакансия", "вакансии", "вакансий")} из ${sources}`,
    sourceCount: (count) => `${count} ${pluralRu(count, "источника", "источников", "источников")}`,
    searchLabel: "Поиск по названию вакансии или компании",
    searchPlaceholder: "Название или компания",
    searchButton: "Найти",
    clearSearch: "Очистить поиск",
    results: (shown, total) => ["Показано ", shown, " из ", total],
    sortLabel: "Сортировка",
    sortNewest: "Сначала новые",
    sortBest: "Лучшее совпадение",
    sortSalary: "По зарплате",
    pagesLabel: "Страницы",
    previous: "Назад",
    pageOf: (page, pages) => `Страница ${page} из ${pages}`,
    next: "Дальше",
    emptyTitle: "Вакансий пока нет",
    emptyText: "Запустите npm run collect, чтобы наполнить базу.",
    noMatchTitle: "Ничего не найдено",
    noMatchText: "Попробуйте сбросить поиск или фильтры.",
    clearFilters: "Сбросить фильтры",
  },
  card: {
    fit: "Подходите",
    maybe: "Можно попробовать",
    no: "Не подходите",
    openWhy: (title) => `Почему такой вердикт: ${title}`,
    notEligible: (_country, code) => `Не берут из ${RU_FROM[code] ?? "вашей страны"}`,
    noSkills: "Навыки не найдены",
    missing: (skills, more) => `Не хватает: ${skillNames(skills, more)}`,
    fewCore: "Мало ключевых навыков",
    more: (count) => `+${count} ещё`,
    variants: (count) => `Ещё ${count} ${pluralRu(count, "вариант", "варианта", "вариантов")}`,
    via: (source) => `Источник: ${source}`,
    viaCompany: "Источник: сайт компании",
  },
  send: {
    email: "Написать на почту",
    chat: "Написать в Telegram",
    mailHint: "В почте будет только тема. Текст письма скопируется, вставьте его сами.",
    chatHint: "Письмо скопируется, вставьте его в чат.",
    mailToast: "Письмо скопировано, вставьте его в письмо.",
    chatToast: "Письмо скопировано, вставьте его в чат.",
    error: "Не удалось скопировать письмо. Откройте вакансию и скопируйте его там.",
    resume: "Прикрепите резюме перед отправкой.",
    question: "Уже отправили письмо?",
    yes: "Да, откликнулся",
    no: "Не сейчас",
  },
  drawer: {
    back: "Назад",
    close: "Закрыть",
    openOn: (source) => `Открыть на ${source}`,
    openOnCompany: "Открыть на сайте компании",
    youHave: "Уже есть",
    skillRing: (have, total) => `Совпало навыков: ${have} из ${total}`,
    skillRingCaption: "навыков совпало",
    missingRequired: "Не хватает: обязательные",
    missingOptional: "Не хватает: желательно",
    location: "Местоположение",
    notEligible: (country) => `Недоступно: ${country}`,
    coverLetter: "Письмо",
    letterText: "Текст письма",
    copyLetter: "Скопировать письмо",
    write: "Написать",
    apply: "Откликнуться",
    copied: "Скопировано",
    letterCopied: "Письмо скопировано",
    copyFailed: "Не удалось скопировать. Выделите текст и скопируйте сами.",
    letterLoadFailed:
      "Не удалось загрузить вакансию. Проверьте, нет ли в ней особых инструкций перед отправкой.",
    improve: "Улучшить с ИИ",
    improveWarning:
      "Совпавшие навыки, «О себе», страна и эта вакансия уйдут во внешний ИИ-сервис (Kilo), он может их сохранить.",
    improving: "Ждём ответ ИИ, до 40 секунд…",
    improveFailed: "ИИ в этот раз не помог. Письмо не изменилось.",
  },
  marks: {
    lists: "Списки вакансий",
    views: {
      all: "Все",
      later: "Отложенные",
      applied: "Откликнулся",
      hidden: "Скрытые",
    },
    actions: {
      applied: "Откликнулся",
      later: "Отложить",
      hidden: "Скрыть",
    },
    group: (title) => `Ваша отметка: ${title}`,
    appliedOn: (date) => `Откликнулся ${date}`,
    backOn: (date) => `Вернётся ${date}`,
    undo: "Отменить",
    markedApplied: "Отмечено: откликнулся",
    hiddenUntil: (date) => `Отложено до ${date}`,
    jobHidden: "Вакансия скрыта",
    removed: "Отметка снята",
    saveFailed: "Браузер не дал сохранить отметку.",
    showMore: "Показать ещё",
    loadFailed: "Не удалось загрузить карточки целиком.",
    gone: "Вакансии больше нет на сайте",
    emptyLater: "Отложенных вакансий нет.",
    emptyApplied: "Откликов пока нет.",
    emptyHidden: "Скрытых вакансий нет.",
  },
  filters: {
    title: "Фильтры",
    country: "Страна",
    verdict: "Вердикт",
    fit: "Подходите",
    maybe: "Можно попробовать",
    no: "Не подходите",
    seniority: "Уровень",
    format: "Формат работы",
    language: "Язык",
    allLanguages: "Все",
    english: "Английский",
    russian: "Русский",
    minSalary: "Минимальная зарплата ($ в год)",
    salaryLow: "Минимум — 1 000 $ в год",
    salaryNan: "Введите число, только цифры",
    age: "Возраст вакансии",
    anyAge: "Любой",
    ageDays: (days) => `${days} ${pluralRu(days, "день", "дня", "дней")}`,
    yourSkills: "Ваши навыки",
  },
  skills: {
    title: "Ваши навыки",
    close: "Закрыть",
    remove: (name) => `Удалить ${name}`,
    empty: "Навыков пока нет. Добавьте из резюме или по одному.",
    addSkill: "Добавить навык",
    placeholder: "например, React",
    add: "Добавить",
    pasteResume: "Вставьте резюме",
    findSkills: "Найти навыки",
    uploadPdf: "Загрузить PDF",
    privacy: "Резюме остаётся в этом браузере. Сохраняются только названия навыков.",
    cancel: "Отмена",
    save: "Сохранить навыки",
    saved: "Навыки сохранены",
    cta: "Добавьте навыки, чтобы видеть подходящие вакансии.",
    editSkills: "Изменить навыки",
    addSkills: "Добавить навыки",
    notFound: (where) => `В ${where} известных навыков не найдено.`,
    found: (found, added, where) =>
      `Найдено ${found} ${pluralRu(found, "навык", "навыка", "навыков")} в ${where}, новых: ${added}.`,
    notInList: (name) => `«${name}» нет в списке навыков.`,
    pdfReading: "Читаем PDF…",
    pdfNoText: "В этом PDF нет текста, возможно, это скан. Вставьте текст резюме.",
    pdfError: "Не удалось прочитать файл. Проверьте, что это PDF.",
    whereEntry: "вашей записи",
    wherePdf: "PDF",
    whereText: "тексте",
    dropHint: "PDF можно перетащить сюда.",
    dropHere: "Отпустите PDF здесь",
    pdfNotPdf: "Можно прочитать только PDF.",
    forCoverLetters: "Для писем",
    letterName: "Имя",
    letterAbout: "О себе",
    letterGithub: "GitHub",
    letterPortfolio: "Портфолио",
    detailsVisitor: "Используется в письмах. Хранится только на этом устройстве.",
    detailsAccount: "Используется в письмах. Хранится в аккаунте в зашифрованном виде.",
  },
  hints: {
    title: "Подсказки к резюме",
    intro:
      "Сравните резюме с требованиями вакансии. Подскажем, какие навыки стоит описать подробнее.",
    paste: "Вставить текст резюме",
    upload: "Загрузить PDF",
    textLabel: "Текст резюме",
    compare: "Сравнить",
    privacy: "Резюме остаётся в вашем браузере.",
    replace: "Другое резюме",
    once: {
      title: "Одно упоминание",
      explanation: "Назовите проект и опишите, что вы в нём делали.",
    },
    raise: {
      title: "Стоит поднять выше",
      explanation: "Первое упоминание ближе к концу. Перенесите его в начало резюме.",
    },
    unmentioned: {
      title: "Есть у вас, но нет в резюме",
      explanation: "Добавьте пример работы с каждым из этих навыков.",
    },
    absent: {
      title: "Нет в резюме и профиле",
      explanation: "Указывайте только то, с чем действительно работали.",
    },
    required: "обязательно",
    optional: "желательно",
    covered: "В резюме есть все навыки из вакансии.",
  },
  account: {
    signIn: "Войти",
    signInTitle: "Войдите через GitHub, чтобы сохранить навыки и резюме",
    signOut: "Выйти",
    signInFailed: "Не удалось войти через GitHub. Попробуйте ещё раз.",
    resumeSaved:
      "Резюме сохраняется в вашем аккаунте в зашифрованном виде. Видите его только вы. Навыки ищутся в этом браузере.",
    saveFailed: "Не удалось сохранить. Войдите заново и повторите.",
    conflict:
      "Профиль изменён в другой вкладке или на другом устройстве. Ваши правки остались здесь.",
    overwrite: "Всё равно сохранить мою версию",
    deleteData: "Удалить мои данные",
    deleteConfirm:
      "Будут удалены аккаунт, навыки и сохранённое резюме. Отметки на вакансиях тоже удалятся. Отменить нельзя.",
    deleteYes: "Удалить всё",
    deleteNo: "Оставить",
    deleting: "Удаляю…",
    deleted: "Ваши данные удалены",
    deleteFailed: "Не удалось удалить. Проверьте связь и повторите.",
  },
  topMissing: {
    title: "Навыки, которых не хватает",
    hint: "Самые частые пробелы в показанных вакансиях",
  },
  theme: {
    toggle: "Сменить тему",
  },
  lang: {
    label: "Язык",
  },
};

const TREES: Record<Lang, Messages> = { en, ru };

/** The message tree for a language. */
export function messages(lang: Lang): Messages {
  return TREES[lang];
}
