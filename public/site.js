(function () {
  'use strict';

  document.documentElement.classList.add('js');

  const PAGE = document.body.getAttribute('data-page') || 'home';
  const IMAGE_PATH = '/images/church/church-';
  const MAX_BG_IMAGES = 12;
  const REDUCED_MOTION = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const FALLBACK_VERSE = {
    text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.',
    reference: 'John 3:16'
  };

  // ---------- Languages: English and Tok Pisin ----------
  const I18N = {
    en: {
      'nav.home': 'Home', 'nav.about': 'About', 'nav.ministries': 'Ministries', 'nav.notices': 'Notice Board',
      'nav.sermons': 'Sermons', 'nav.gallery': 'Gallery', 'nav.prayer': 'Prayer', 'nav.contact': 'Contact',
      'banner.urgent': 'URGENT',
      'hero.title': 'Welcome to Our Church Family',
      'hero.text': "A place to worship, learn from God's word and grow together in love.",
      'hero.events': 'Upcoming Events', 'hero.visit': 'Visit Us',
            'verse.label': 'Our Church Verse',
      'notices.title': 'Notice Board', 'notices.all': 'See the full notice board',
      'events.title': 'Upcoming Events', 'about.title': 'About the Church', 'ministries.title': 'Our Ministries',
      'min.general': 'General', 'min.evangelist': 'Evangelist and Sermons', 'min.youth': 'Youth Ministry',
      'min.men': "Men's Ministry", 'min.women': "Women's Ministry", 'min.sunday_school': 'Sunday School',
      'min.mothers': "Mothers' Fellowship", 'min.fathers': "Fathers' Fellowship",
      'min.youth.d': 'Growing young people in faith.', 'min.men.d': 'Brothers serving and growing together.',
      'min.women.d': 'Sisters encouraging one another.', 'min.sunday_school.d': "Learning God's word at every age.",
      'min.mothers.d': 'Support and prayer for mothers.', 'min.fathers.d': 'Leading families with faith.',
      'sermons.link': 'Listen to sermons',
      'announcements.title': 'General Announcements', 'verses.title': 'Bible Verses', 'gallery.title': 'Photo Gallery',
      'contact.title': 'Contact Us', 'contact.address': 'Address', 'contact.phone': 'Phone', 'contact.email': 'Email',
      'contact.times': 'Service times',
      'footer.rights': 'All rights reserved.', 'footer.admin': 'Admin Login',
      'sermons.page.title': 'Sermons', 'sermons.page.text': 'Listen to or watch our sermons.',
      'notices.page.title': 'Notice Board', 'notices.page.text': 'The latest notices from our church family.',
      'prayer.title': 'Prayer Requests', 'prayer.text': 'Share a prayer request. Our church leaders will pray for you.',
      'prayer.name': 'Your name', 'prayer.contact': 'Phone or email (optional)', 'prayer.message': 'Your prayer request',
      'prayer.send': 'Send prayer request', 'prayer.note': 'Only our church leaders can read your request.',
      'prayer.thanks': 'Thank you. Your prayer request was sent. We are praying for you.',
      'loading': 'Loading...', 'common.error': 'Could not load this. Please refresh the page.',
      'net.error': 'Could not reach the server. Please try again.',
      'events.empty': 'No upcoming events right now. Please check back soon.',
      'announcements.empty': 'No announcements yet. Please check back soon.',
      'notices.empty': 'No notices right now.', 'verses.empty': 'No Bible verses have been added yet.',
      'gallery.empty': 'No photos have been added yet.', 'gallery.all': 'All',
      'sermons.empty': 'No sermons have been added yet.',
      'tag.urgent': 'URGENT', 'tag.pinned': 'Pinned', 'notice.until': 'Until {date}', 'bible.ref': 'Bible reference: {ref}',
      'sermon.play': 'Play video', 'sermon.open': 'Open the video link', 'sermon.by': 'By {name}',
      'like': 'Like', 'liked': 'Liked', 'comments': 'Comments',
      'comment.name': 'Your name', 'comment.text': 'Write a comment...', 'comment.send': 'Post comment',
      'comment.sending': 'Sending...', 'comment.none': 'No comments yet. Be the first!',
      'challenge.label': 'Answer', 'challenge.q': 'What is {a} + {b}?',
      'views.one': '1 view', 'views.many': '{n} views'
    },
    tpi: {
      'nav.home': 'Hom', 'nav.about': 'Long Mipela', 'nav.ministries': 'Ol Wok', 'nav.notices': 'Bord Tok Save',
      'nav.sermons': 'Ol Sermon', 'nav.gallery': 'Ol Piksa', 'nav.prayer': 'Prea', 'nav.contact': 'Kontak',
      'banner.urgent': 'HARAP',
      'hero.title': 'Welkam Long Tent City Sios Bilong Krais',
      'hero.text': 'Ples bilong lotu, lainim Tok bilong God, na i go bikpela wantaim long laikim narapela.',
      'hero.events': 'Ol Samting i Kam', 'hero.visit': 'Kam Lukim Mipela',
            'verse.label': 'Vas Bilong Church Bilong Mipela',
      'notices.title': 'Bord Bilong Tok Save', 'notices.all': 'Lukim olgeta Tok Save',
      'events.title': 'Ol Samting i Kam', 'about.title': 'Long Church Bilong Mipela', 'ministries.title': 'Ol Wok Bilong Church Bilong Mipela',
      'min.general': 'Olgeta', 'min.evangelist': 'Evangelis na Ol Sermon', 'min.youth': 'Wok Bilong Yangpela',
      'min.men': 'Wok Bilong Ol Man', 'min.women': 'Wok Bilong Ol Meri', 'min.sunday_school': 'Sande Skul',
      'min.mothers': 'Poroman Bilong Ol Mama', 'min.fathers': 'Poroman Bilong Ol Papa',
      'min.youth.d': 'Halivim ol yangpela long i go bikpela long bilip.', 'min.men.d': 'Ol brata i wok wantaim na i go het wantaim.',
      'min.women.d': 'Ol sista i strongim narapela narapela.', 'min.sunday_school.d': 'Lainim Tok bilong God long olgeta krismas.',
      'min.mothers.d': 'Sapot na prea bilong ol mama.', 'min.fathers.d': 'Stiaim famili wantaim bilip.',
      'sermons.link': 'Harim ol sermon',
      'announcements.title': 'Ol Tok Save Long Olgeta', 'verses.title': 'Ol Vas Bilong Baibel', 'gallery.title': 'Ol Piksa',
      'contact.title': 'Toktok Wantaim Mipela', 'contact.address': 'Adres', 'contact.phone': 'Fon', 'contact.email': 'Email',
      'contact.times': 'Taim Bilong Lotu',
      'footer.rights': 'Olgeta rait i stap.', 'footer.admin': 'Admin Sain In',
      'sermons.page.title': 'Ol Sermon', 'sermons.page.text': 'Harim o lukim ol sermon bilong mipela.',
      'notices.page.title': 'Bord Bilong Tok Save', 'notices.page.text': 'Ol nupela tok save bilong famili bilong church.',
      'prayer.title': 'Ol Askim Bilong Prea', 'prayer.text': 'Salim wanpela askim bilong prea. Ol lida bilong church bai prea long yu.',
      'prayer.name': 'Nem bilong yu', 'prayer.contact': 'Fon o email (yu no mas)', 'prayer.message': 'Askim bilong prea bilong yu',
      'prayer.send': 'Salim askim bilong prea', 'prayer.note': 'Ol lida bilong church tasol i ken ritim askim bilong yu.',
      'prayer.thanks': 'Tenkyu. Askim bilong yu i go pinis. Mipela i prea long yu.',
      'loading': 'I wetim...', 'common.error': 'I no inap kisim dispela. Plis kamapim gen pes.',
      'net.error': 'I no inap kisim server. Plis traim gen.',
      'events.empty': 'Nogat ol samting i kam nau. Plis kam bek bihain.',
      'announcements.empty': 'Nogat tok save yet. Plis kam bek bihain.',
      'notices.empty': 'Nogat tok save nau.', 'verses.empty': 'Nogat vas bilong Baibel yet.',
      'gallery.empty': 'Nogat piksa yet.', 'gallery.all': 'Olgeta',
      'sermons.empty': 'Nogat sermon yet.',
      'tag.urgent': 'HARAP', 'tag.pinned': 'Pin', 'notice.until': 'Inap long {date}', 'bible.ref': 'Baibel: {ref}',
      'sermon.play': 'Pleim vidio', 'sermon.open': 'Opim vidio link', 'sermon.by': 'Long {name}',
      'like': 'Laikim', 'liked': 'Yu laikim', 'comments': 'Ol komen',
      'comment.name': 'Nem bilong yu', 'comment.text': 'Raitim wanpela komen...', 'comment.send': 'Salim komen',
      'comment.sending': 'Salim...', 'comment.none': 'Nogat komen yet. Yu namba wan!',
      'challenge.label': 'Anser', 'challenge.q': 'Wanem em {a} + {b}?',
      'views.one': '1 lukim', 'views.many': '{n} lukim'
    }
  };

  let lang = 'en';
  const rerenderers = [];

  function t(key, vars) {
    let value = (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
    if (vars) {
      Object.keys(vars).forEach((name) => {
        value = value.split('{' + name + '}').join(String(vars[name]));
      });
    }
    return value;
  }

  // ---------- Helpers (all text goes in with textContent, never innerHTML) ----------
  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch (e) {
      return null;
    }
    return null;
  }

  function formatDate(iso) {
    const parts = String(iso).slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return String(iso);
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('en-GB', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
  }

  function formatShortDateTime(stamp) {
    const date = new Date(String(stamp).replace(' ', 'T') + 'Z');
    if (isNaN(date.getTime())) return '';
    return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function labelFor(key) {
    return t('min.' + key);
  }

  function randomHex(bytes) {
    const array = new Uint8Array(bytes);
    window.crypto.getRandomValues(array);
    return Array.prototype.map.call(array, (b) => ('0' + b.toString(16)).slice(-2)).join('');
  }

  // An anonymous random id kept in this browser, only used so one visitor can like an item once.
  let visitorId = null;
  function getVisitorId() {
    if (visitorId) return visitorId;
    const saved = store('church_visitor');
    if (saved && /^[a-f0-9]{32}$/.test(saved)) {
      visitorId = saved;
    } else {
      visitorId = randomHex(16);
      store('church_visitor', visitorId);
    }
    return visitorId;
  }

  function request(method, url, body) {
    const options = {
      method: method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'X-Visitor-Id': getVisitorId() }
    };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    return fetch(url, options).then(
      (response) =>
        response
          .json()
          .catch(() => ({}))
          .then((data) => {
            if (!response.ok) throw new Error(data.error || 'Request failed (' + response.status + ')');
            return data;
          }),
      () => {
        throw new Error(t('net.error'));
      }
    );
  }

  function registerRenderer(fn) {
    rerenderers.push(fn);
    fn();
  }

  // ---------- Smooth reveal ----------
  let revealObserver = null;
  if ('IntersectionObserver' in window) {
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
  }

  function reveal(node) {
    node.classList.add('reveal');
    if (revealObserver) revealObserver.observe(node);
    else node.classList.add('visible');
  }

  function revealExisting() {
    document.querySelectorAll('.reveal').forEach((node) => {
      if (revealObserver) revealObserver.observe(node);
      else node.classList.add('visible');
    });
  }

  // ---------- Theme (dark mode) ----------
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const icon = $('theme-icon');
    if (icon) icon.textContent = theme === 'dark' ? '\u2600' : '\u263E';
  }

  function initTheme() {
    let theme = store('church_theme');
    if (theme !== 'dark' && theme !== 'light') {
      theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    applyTheme(theme);
    const button = $('theme-toggle');
    if (!button) return;
    button.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      store('church_theme', next);
      applyTheme(next);
    });
  }

  // ---------- Language ----------
  function applyLanguage(next) {
    lang = next === 'tpi' ? 'tpi' : 'en';
    store('church_lang', lang);
    document.documentElement.setAttribute('lang', lang);
    document.querySelectorAll('[data-i18n]').forEach((node) => {
      node.textContent = t(node.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-ph]').forEach((node) => {
      node.setAttribute('placeholder', t(node.getAttribute('data-i18n-ph')));
    });
    const button = $('lang-toggle');
    if (button) button.textContent = lang === 'tpi' ? 'English' : 'Tok Pisin';
    updateBadges();
    rerenderers.forEach((fn) => fn());
  }

  function initLanguage() {
    const saved = store('church_lang');
    if (saved === 'tpi') applyLanguage('tpi');
    const button = $('lang-toggle');
    if (button) {
      button.addEventListener('click', () => applyLanguage(lang === 'en' ? 'tpi' : 'en'));
    }
  }

  // ---------- Menu, scroll progress, back-to-top ----------
  function initMenu() {
    const header = $('site-header');
    const button = $('menu-toggle');
    const nav = $('site-nav');
    if (!header || !button || !nav) return;

    function setOpen(open) {
      header.classList.toggle('nav-open', open);
      button.setAttribute('aria-expanded', String(open));
    }
    button.addEventListener('click', () => setOpen(!header.classList.contains('nav-open')));
    nav.addEventListener('click', (event) => {
      if (event.target.tagName === 'A') setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') setOpen(false);
    });

    const path = window.location.pathname.replace(/\.html$/, '').replace(/\/$/, '');
    nav.querySelectorAll('a').forEach((link) => {
      if (link.getAttribute('href') === path && path !== '') link.classList.add('current');
    });
  }

  function initScrollUi() {
    const bar = $('scroll-progress');
    const topButton = $('to-top');
    function update() {
      const scrolled = window.scrollY || document.documentElement.scrollTop;
      const height = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) bar.style.width = (height > 0 ? Math.min(100, (scrolled / height) * 100) : 0) + '%';
      if (topButton) topButton.hidden = scrolled < 600;
    }
    window.addEventListener('scroll', update, { passive: true });
    update();
    if (topButton) {
      topButton.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
      });
    }
  }

    // ---------- Views: every visit is counted, but visitors never see the numbers ----------
  const sentViews = {};

  function updateBadges() {}

  function sendView(section) {
    if (!section || sentViews[section]) return;
    sentViews[section] = true;
    request('POST', '/api/public/views', { section: section }).catch(() => {});
  }

  function trackViews() {
    const nodes = document.querySelectorAll('[data-view]');
    if (!('IntersectionObserver' in window)) {
      nodes.forEach((node) => sendView(node.getAttribute('data-view')));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            observer.unobserve(entry.target);
            sendView(entry.target.getAttribute('data-view'));
          }
        });
      },
      { threshold: 0.01, rootMargin: '0px 0px -30% 0px' }
    );
    nodes.forEach((node) => observer.observe(node));
  }

  function startViews() {
    trackViews();
  }
  // ---------- Spam check question (3 + 4) ----------
  function createChallenge() {
    const row = el('div', 'challenge-row');
    const question = el('span', 'challenge-q');
    const input = el('input', 'challenge-answer');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.maxLength = 3;
    input.autocomplete = 'off';
    input.required = true;
    row.appendChild(question);
    row.appendChild(input);
    let token = '';
    let numbers = null;

    function paintQuestion() {
      input.setAttribute('aria-label', t('challenge.label'));
      input.setAttribute('placeholder', t('challenge.label'));
      if (numbers) question.textContent = t('challenge.q', numbers);
    }

    function refresh() {
      input.value = '';
      return request('GET', '/api/public/challenge')
        .then((data) => {
          token = data.token;
          const match = /(\d+) \+ (\d+)/.exec(data.question || '');
          numbers = match ? { a: match[1], b: match[2] } : null;
          if (numbers) paintQuestion();
          else question.textContent = data.question || '';
        })
        .catch(() => {
          question.textContent = t('net.error');
        });
    }

    paintQuestion();
    return {
      row: row,
      refresh: refresh,
      repaint: paintQuestion,
      getToken: () => token,
      getAnswer: () => input.value
    };
  }

    // ---------- Likes and comments ----------
  function buildEngage(type, item, onChange) {
    const wrap = el('div', 'engage');
    const bar = el('div', 'engage-bar');
    const likeButton = el('button', 'pill-btn');
    likeButton.type = 'button';
    const commentButton = el('button', 'pill-btn');
    commentButton.type = 'button';
    bar.appendChild(likeButton);
    bar.appendChild(commentButton);
    wrap.appendChild(bar);
    const likeError = el('p', 'form-error');
    likeError.hidden = true;
    wrap.appendChild(likeError);

    const box = el('div', 'comments-box');
    box.hidden = true;
    const list = el('div', 'comment-list');
    box.appendChild(list);
    wrap.appendChild(box);

    const form = el('form', 'comment-form');
    const nameInput = el('input');
    nameInput.type = 'text';
    nameInput.maxLength = 40;
    nameInput.required = true;
    nameInput.value = store('church_commenter') || '';
    const textArea = el('textarea');
    textArea.rows = 3;
    textArea.maxLength = 500;
    textArea.required = true;
    const sendButton = el('button', 'btn btn-primary');
    sendButton.type = 'submit';
    const formError = el('p', 'form-error');
    formError.hidden = true;
    form.appendChild(nameInput);
    form.appendChild(textArea);
    form.appendChild(sendButton);
    form.appendChild(formError);
    box.appendChild(form);

    let comments = [];
    let loaded = false;

    function paint() {
      likeButton.classList.toggle('liked', Boolean(item.liked));
      likeButton.setAttribute('aria-pressed', item.liked ? 'true' : 'false');
      likeButton.textContent = '\u2665 ' + (item.liked ? t('liked') : t('like')) + ' (' + (item.like_count || 0) + ')';
      commentButton.setAttribute('aria-expanded', box.hidden ? 'false' : 'true');
      commentButton.textContent = t('comments') + ' (' + (item.comment_count || 0) + ')';
      nameInput.setAttribute('placeholder', t('comment.name'));
      nameInput.setAttribute('aria-label', t('comment.name'));
      textArea.setAttribute('placeholder', t('comment.text'));
      textArea.setAttribute('aria-label', t('comment.text'));
      sendButton.textContent = t('comment.send');
    }

    function renderComments() {
      list.textContent = '';
      if (comments.length === 0) {
        list.appendChild(el('p', 'comment-empty', t('comment.none')));
        return;
      }
      comments.forEach((comment) => {
        const row = el('div', 'comment-item');
        const head = el('div');
        head.appendChild(el('span', 'comment-name', comment.name));
        head.appendChild(el('span', 'comment-time', formatShortDateTime(comment.created_at)));
        row.appendChild(head);
        row.appendChild(el('p', 'comment-body', comment.body));
        list.appendChild(row);
      });
    }

    function loadComments() {
      list.textContent = '';
      list.appendChild(el('p', 'comment-empty', t('loading')));
      request('GET', '/api/public/comments?type=' + encodeURIComponent(type) + '&id=' + encodeURIComponent(item.id))
        .then((data) => {
          comments = data.items;
          loaded = true;
          renderComments();
        })
        .catch((err) => {
          list.textContent = '';
          list.appendChild(el('p', 'form-error', err.message));
        });
    }

    likeButton.addEventListener('click', () => {
      likeButton.disabled = true;
      likeError.hidden = true;
      request('POST', '/api/public/likes', { type: type, id: item.id })
        .then((result) => {
          item.liked = result.liked ? 1 : 0;
          item.like_count = result.like_count;
          paint();
          likeButton.classList.add('pop');
          setTimeout(() => likeButton.classList.remove('pop'), 400);
          if (onChange) onChange(item);
        })
        .catch((err) => {
          likeError.textContent = err.message;
          likeError.hidden = false;
        })
        .then(() => {
          likeButton.disabled = false;
        });
    });

    commentButton.addEventListener('click', () => {
      box.hidden = !box.hidden;
      paint();
      if (!box.hidden && !loaded) loadComments();
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      formError.hidden = true;
      sendButton.disabled = true;
      sendButton.textContent = t('comment.sending');
      request('POST', '/api/public/comments', {
        type: type,
        id: item.id,
        name: nameInput.value,
        body: textArea.value
      })
        .then((result) => {
          store('church_commenter', nameInput.value.trim());
          comments.push(result.item);
          item.comment_count = (item.comment_count || 0) + 1;
          textArea.value = '';
          renderComments();
          paint();
          if (onChange) onChange(item);
        })
        .catch((err) => {
          formError.textContent = err.message;
          formError.hidden = false;
        })
        .then(() => {
          sendButton.disabled = false;
          sendButton.textContent = t('comment.send');
        });
    });

    paint();
    return wrap;
  }

  // ---------- Urgent banner and notices ----------
  let noticesPromise = null;
  function getNotices() {
    if (!noticesPromise) {
      noticesPromise = request('GET', '/api/public/notices').then((data) => data.items);
    }
    return noticesPromise;
  }

  function loadUrgentBanner() {
    const banner = $('urgent-banner');
    if (!banner) return;
    getNotices()
      .then((items) => {
        const urgent = items.find((item) => item.urgent);
        if (!urgent) return;
        const link = $('urgent-link');
        link.textContent = urgent.title;
        link.setAttribute('href', '/notices');
        banner.hidden = false;
      })
      .catch(() => {});
  }

  function noticeCard(item) {
    const card = el('article', 'notice' + (item.urgent ? ' urgent' : '') + (item.pinned ? ' pinned' : ''));
    const tags = el('div', 'notice-tags');
    if (item.urgent) tags.appendChild(el('span', 'tag tag-urgent', t('tag.urgent')));
    if (item.pinned) tags.appendChild(el('span', 'tag tag-pinned', '\uD83D\uDCCC ' + t('tag.pinned')));
       tags.appendChild(el('span', 'tag tag-ministry', labelFor(item.ministry)));
    if (item.category && item.category !== 'general') tags.appendChild(el('span', 'tag', t('cat.' + item.category)));
     card.appendChild(tags);
    const noticeHead = el('h3');
    const noticeLink = el('a', null, item.title);
    noticeLink.href = '/notices?id=' + item.id;
    noticeHead.appendChild(noticeLink);
    card.appendChild(noticeHead);
    card.appendChild(
      el('p', 'meta', formatDate(item.created_at) + (item.expires_at ? ' \u2022 ' + t('notice.until', { date: formatDate(item.expires_at) }) : ''))
    );
      card.appendChild(el('p', 'body-text', shortText(item.body, 220)));
    if (item.attachment_count) card.appendChild(el('p', 'meta', '\uD83D\uDCCE ' + item.attachment_count));
    const readMore = el('a', 'btn', t('notice.read'));
    readMore.href = '/notices?id=' + item.id;
    card.appendChild(readMore);
    card.appendChild(buildEngage('notice', item));
    return card;
  }

  function loadNoticeList(container, limit) {
    return getNotices()
      .then((items) => {
        registerRenderer(() => {
          container.textContent = '';
          const shown = limit ? items.slice(0, limit) : items;
          if (shown.length === 0) {
            container.appendChild(el('p', 'empty', t('notices.empty')));
            return;
          }
          shown.forEach((item) => {
            const card = noticeCard(item);
            container.appendChild(card);
            reveal(card);
          });
        });
      })
      .catch(() => {
        container.textContent = '';
        container.appendChild(el('p', 'error-note', t('common.error')));
      });
  }

  // ---------- Home page: verse, events, announcements, verses, gallery ----------
  
  function loadVerseOfDay() {
    const text = $('vod-text');
    const ref = $('vod-ref');
    if (!text || !ref) return;
    request('GET', '/api/public/main-verse')
      .then((data) => {
        text.textContent = '\u201C' + data.text + '\u201D';
        ref.textContent = data.reference;
      })
      .catch(() => {});
  }
  function loadEvents() {
    const list = $('events-list');
    request('GET', '/api/public/events')
      .then((data) => {
        registerRenderer(() => {
          list.textContent = '';
          if (data.items.length === 0) {
            list.appendChild(el('p', 'empty', t('events.empty')));
            return;
          }
          data.items.forEach((item) => {
            const card = el('article', 'card');
            card.appendChild(el('span', 'badge', labelFor(item.ministry)));
            card.appendChild(el('h3', null, item.title));
            card.appendChild(el('p', 'meta', formatDate(item.event_date) + (item.location ? ' \u2022 ' + item.location : '')));
            if (item.description) card.appendChild(el('p', 'body-text', item.description));
            list.appendChild(card);
            reveal(card);
          });
        });
      })
      .catch(() => {
        list.textContent = '';
        list.appendChild(el('p', 'error-note', t('common.error')));
      });
  }

  function loadAnnouncements() {
    const feeds = document.querySelectorAll('[data-feed]');
    request('GET', '/api/public/announcements')
      .then((data) => {
        registerRenderer(() => {
          feeds.forEach((feed) => {
            const key = feed.getAttribute('data-feed');
            const items = data.items.filter((item) => item.ministry === key);
            feed.textContent = '';
            if (items.length === 0) {
              feed.appendChild(el('p', 'empty', t('announcements.empty')));
              return;
            }
            items.forEach((item) => {
              const card = el('article', 'card');
              card.appendChild(el('h3', null, item.title));
              card.appendChild(el('p', 'meta', formatDate(item.created_at)));
              card.appendChild(el('p', 'body-text', item.description));
              if (item.bible_reference) {
                card.appendChild(el('p', 'reference', t('bible.ref', { ref: item.bible_reference })));
              }
              card.appendChild(buildEngage('announcement', item));
              feed.appendChild(card);
              reveal(card);
            });
          });
        });
      })
      .catch(() => {
        feeds.forEach((feed) => {
          feed.textContent = '';
          feed.appendChild(el('p', 'error-note', t('common.error')));
        });
      });
  }

  function loadVerses() {
    const list = $('verses-list');
    request('GET', '/api/public/verses')
      .then((data) => {
        registerRenderer(() => {
          list.textContent = '';
          if (data.items.length === 0) {
            list.appendChild(el('p', 'empty', t('verses.empty')));
            return;
          }
          data.items.forEach((item) => {
            const card = el('article', 'card');
            card.appendChild(el('span', 'badge', labelFor(item.ministry)));
            card.appendChild(el('p', 'verse-text', '\u201C' + item.text + '\u201D'));
            card.appendChild(el('p', 'reference', item.reference));
            list.appendChild(card);
            reveal(card);
          });
        });
      })
      .catch(() => {
        list.textContent = '';
        list.appendChild(el('p', 'error-note', t('common.error')));
      });
  }

  // ---------- Gallery with filter, lightbox, likes and comments ----------
  let photos = [];
  let activeFilter = 'all';
  let lastFocus = null;

  function statsText(photo) {
    return '\u2665 ' + (photo.like_count || 0) + ' \u2022 ' + t('comments') + ' ' + (photo.comment_count || 0);
  }

  function buildFilters() {
     const box = $('gallery-filters');
    if (!box) return;
    box.textContent = '';
    const present = [];
    photos.forEach((photo) => {
      if (present.indexOf(photo.ministry) === -1) present.push(photo.ministry);
    });
    if (present.length === 0) return;
    ['all'].concat(present).forEach((key) => {
      const button = el('button', 'filter-btn' + (key === activeFilter ? ' active' : ''), key === 'all' ? t('gallery.all') : labelFor(key));
      button.type = 'button';
      button.addEventListener('click', () => {
        activeFilter = key;
        buildFilters();
        renderGallery();
      });
      box.appendChild(button);
    });
  }

  function renderGallery() {
    const grid = $('gallery-grid');
    grid.textContent = '';
    const shown = photos.filter((photo) => activeFilter === 'all' || photo.ministry === activeFilter);
    if (shown.length === 0) {
      grid.appendChild(el('p', 'empty', t('gallery.empty')));
      return;
    }
    shown.forEach((photo) => {
      const button = el('button', 'gallery-item');
      button.type = 'button';
      const img = el('img');
      img.src = photo.url;
      img.alt = photo.caption || 'Church photo';
      img.loading = 'lazy';
      button.appendChild(img);
      if (photo.caption) button.appendChild(el('span', null, photo.caption));
      photo.statsEl = el('span', 'gallery-stats', statsText(photo));
      button.appendChild(photo.statsEl);
      button.addEventListener('click', () => openLightbox(photo, button));
      grid.appendChild(button);
      reveal(button);
    });
  }

  function openLightbox(photo, opener) {
    const box = $('lightbox');
    lastFocus = opener;
    $('lightbox-img').src = photo.url;
    $('lightbox-img').alt = photo.caption || 'Church photo';
    $('lightbox-caption').textContent = photo.caption || '';
    const engage = $('lightbox-engage');
    engage.textContent = '';
    engage.appendChild(
      buildEngage('photo', photo, () => {
        if (photo.statsEl) photo.statsEl.textContent = statsText(photo);
      })
    );
    box.hidden = false;
    $('lightbox-close').focus();
  }

  function closeLightbox() {
    const box = $('lightbox');
    if (!box || box.hidden) return;
    box.hidden = true;
    $('lightbox-img').removeAttribute('src');
    $('lightbox-engage').textContent = '';
    if (lastFocus) lastFocus.focus();
  }

  function initLightbox() {
    const box = $('lightbox');
    if (!box) return;
    $('lightbox-close').addEventListener('click', closeLightbox);
    box.addEventListener('click', (event) => {
      if (event.target === box) closeLightbox();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeLightbox();
    });
  }

  function loadGallery(ministry) {
    const grid = $('gallery-grid');
    if (!grid) return;
    request('GET', '/api/public/photos' + (ministry ? '?ministry=' + encodeURIComponent(ministry) : ''))
      .then((data) => {
        photos = data.items;
        registerRenderer(() => {
          buildFilters();
          renderGallery();
        });
      })
      .catch(() => {
        grid.textContent = '';
        grid.appendChild(el('p', 'error-note', t('common.error')));
      });
  }

  // ---------- Sermons page ----------
  function isAllowedEmbed(url) {
    return (
      typeof url === 'string' &&
      (url.indexOf('https://www.youtube-nocookie.com/') === 0 || url.indexOf('https://www.facebook.com/') === 0)
    );
  }

  function sermonCard(item) {
    const card = el('article', 'card sermon-card');
    card.appendChild(el('span', 'badge', labelFor(item.ministry)));
    const sermonHead = el('h3');
    const sermonLink = el('a', null, item.title);
    sermonLink.href = '/sermons?id=' + item.id;
    sermonHead.appendChild(sermonLink);
    card.appendChild(sermonHead);
    const bits = [];
    if (item.speaker) bits.push(t('sermon.by', { name: item.speaker }));
    bits.push(formatDate(item.sermon_date));
    card.appendChild(el('p', 'meta', bits.join(' \u2022 ')));
    if (item.description) card.appendChild(el('p', 'body-text', item.description));

    if (item.kind === 'audio' && item.audio_url) {
      const audio = el('audio');
      audio.controls = true;
      audio.preload = 'none';
      audio.src = item.audio_url;
      card.appendChild(audio);
    }

    if (item.kind === 'video' && isAllowedEmbed(item.embed_url)) {
      const frame = el('div', 'video-frame');
      const play = el('button', 'video-load', '\u25B6 ' + t('sermon.play'));
      play.type = 'button';
      play.addEventListener('click', () => {
        const iframe = document.createElement('iframe');
        iframe.src = item.embed_url;
        iframe.title = item.title;
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture; fullscreen';
        iframe.allowFullscreen = true;
        iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.textContent = '';
        frame.appendChild(iframe);
      });
      frame.appendChild(play);
      card.appendChild(frame);
    }

    if (item.kind === 'video' && typeof item.video_url === 'string' && item.video_url.indexOf('https://') === 0) {
      const wrapper = el('p', 'form-note');
      const link = el('a', null, t('sermon.open'));
      link.href = item.video_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      wrapper.appendChild(link);
      card.appendChild(wrapper);
    }
    return card;
  }

  function loadSermons() {
    const list = $('sermons-list');
    request('GET', '/api/public/sermons')
      .then((data) => {
        registerRenderer(() => {
          list.textContent = '';
          if (data.items.length === 0) {
            list.appendChild(el('p', 'empty', t('sermons.empty')));
            return;
          }
          data.items.forEach((item) => {
            const card = sermonCard(item);
            list.appendChild(card);
            reveal(card);
          });
        });
      })
      .catch(() => {
        list.textContent = '';
        list.appendChild(el('p', 'error-note', t('common.error')));
      });
  }

   // ---------- Prayer page ----------
  function initPrayerPage() {
    const form = $('prayer-form');
    if (!form) return;
    const status = $('prayer-status');
    const button = $('prayer-submit');

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      status.className = 'form-error';
      status.textContent = '';
      button.disabled = true;
      request('POST', '/api/public/prayer-requests', {
        name: form.elements['name'].value,
        contact: form.elements['contact'].value,
        message: form.elements['message'].value
      })
        .then(() => {
          status.className = 'form-success';
          status.textContent = t('prayer.thanks');
          form.reset();
        })
        .catch((err) => {
          status.className = 'form-error';
          status.textContent = err.message;
        })
        .then(() => {
          button.disabled = false;
        });
    });
  }

    
  // ---------- Church photos: slideshow on the HOME page only ----------
  // Put church-1.jpeg (or .jpg / .png / .webp), church-2... in public/images/church/
  const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];

  function tryImage(number, extIndex, done) {
    if (extIndex >= IMAGE_EXTENSIONS.length) return done(null);
    const url = IMAGE_PATH + number + '.' + IMAGE_EXTENSIONS[extIndex];
    const img = new Image();
    img.onload = () => done(url);
    img.onerror = () => tryImage(number, extIndex + 1, done);
    img.src = url;
  }

  function setupBackgrounds() {
    const slidesBox = $('hero-slides');
    const hero = $('home');
    if (!slidesBox || !hero) return;

    const slides = [];
    const dots = [];
    let dotBox = null;
    let current = 0;
    let timer = null;

    function show(index) {
      if (slides.length === 0) return;
      slides[current].classList.remove('active');
      if (dots[current]) dots[current].classList.remove('active');
      current = (index + slides.length) % slides.length;
      slides[current].classList.add('active');
      if (dots[current]) dots[current].classList.add('active');
    }

    function stop() {
      if (timer) clearInterval(timer);
      timer = null;
    }

    function start() {
      stop();
      if (slides.length > 1 && !REDUCED_MOTION && !document.hidden) {
        timer = setInterval(() => show(current + 1), 7000);
      }
    }

    function addDot(index) {
      const dot = el('button', 'hero-dot' + (index === current ? ' active' : ''));
      dot.type = 'button';
      dot.setAttribute('aria-label', 'Show photo ' + (index + 1));
      dot.addEventListener('click', () => {
        show(index);
        start();
      });
      dots.push(dot);
      dotBox.appendChild(dot);
    }

    function buildControls() {
      const prev = el('button', 'hero-arrow hero-prev', '\u2039');
      prev.type = 'button';
      prev.setAttribute('aria-label', 'Previous photo');
      const next = el('button', 'hero-arrow hero-next', '\u203A');
      next.type = 'button';
      next.setAttribute('aria-label', 'Next photo');
      dotBox = el('div', 'hero-dots');

      prev.addEventListener('click', () => {
        show(current - 1);
        start();
      });
      next.addEventListener('click', () => {
        show(current + 1);
        start();
      });

      hero.appendChild(prev);
      hero.appendChild(next);
      hero.appendChild(dotBox);
      slides.forEach((slide, index) => addDot(index));

      // Only a mouse pauses the slideshow (a finger tap on a phone must not).
      hero.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'mouse') stop();
      });
      hero.addEventListener('pointerleave', (event) => {
        if (event.pointerType === 'mouse') start();
      });

      // Swipe left or right on a phone.
      let touchX = null;
      let touchY = null;
      hero.addEventListener(
        'touchstart',
        (event) => {
          touchX = event.touches[0].clientX;
          touchY = event.touches[0].clientY;
        },
        { passive: true }
      );
      hero.addEventListener(
        'touchend',
        (event) => {
          if (touchX === null) return;
          const diffX = event.changedTouches[0].clientX - touchX;
          const diffY = event.changedTouches[0].clientY - touchY;
          touchX = null;
          if (Math.abs(diffX) > 50 && Math.abs(diffX) > Math.abs(diffY)) {
            show(diffX < 0 ? current + 1 : current - 1);
            start();
          }
        },
        { passive: true }
      );

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) stop();
        else start();
      });

      start();
    }

    function addSlide(url) {
      const slide = el('div', 'hero-slide');
      slide.style.backgroundImage = 'url("' + url + '")';
      slidesBox.appendChild(slide);
      slides.push(slide);
      const index = slides.length - 1;
      if (index === 0) {
        // Double frame so the first photo fades in smoothly.
        requestAnimationFrame(() => requestAnimationFrame(() => slide.classList.add('active')));
      } else if (index === 1) {
        buildControls();
      } else {
        addDot(index);
      }
    }

    function probe(number) {
      if (number > MAX_BG_IMAGES) return;
      tryImage(number, 0, (url) => {
        if (!url) return;
        addSlide(url);
        probe(number + 1);
      });
    }

    probe(1);
  }
    // ---------- Words for the new features ----------
  Object.assign(I18N.en, {
    'important.label': 'IMPORTANT', 'important.more': 'Read more',
    'member.open': 'Request to post or upload here', 'member.close': 'Close',
    'member.title': 'Send something to this ministry',
    'member.intro': 'Want to share a post, photo, voice note, video or file? Send it here and the ministry admin will look at it. You can also ask for admin access.',
    'member.name': 'Your name', 'member.contact': 'Phone or email (so the admin can reach you)',
    'member.type': 'What do you want to send?',
    'member.type.post': 'A post or message', 'member.type.photo': 'A photo', 'member.type.voice': 'A voice note',
    'member.type.video': 'A video', 'member.type.file': 'A file (PDF, Word, Excel, PowerPoint)',
    'member.type.access': 'I want admin access', 'member.type.other': 'Something else',
    'member.subject': 'Title (optional)', 'member.message': 'Your message', 'member.file': 'Choose a file',
    'member.send': 'Send to the admin', 'member.sending': 'Sending...',
    'member.thanks': 'Thank you! Your request was sent. The admin will check it.',
    'member.file.big': 'That file is bigger than 25 MB. Please choose a smaller one.',
    'voice.record': 'Record voice note', 'voice.stop': 'Stop', 'voice.again': 'Record again',
    'voice.recording': 'Recording... tap Stop when you finish',
    'voice.ready': 'Your voice note is ready. Listen to it, then press Send.',
    'voice.denied': 'The microphone is blocked. Allow the microphone in your browser, or choose a voice file instead.',
    'voice.unsupported': 'This phone cannot record here. Please choose a voice file instead.',
    'voice.or': 'Or choose a voice file'
  });
  Object.assign(I18N.tpi, {
    'important.label': 'IMPOTAN', 'important.more': 'Ritim moa',
    'member.open': 'Askim long putim samting long hia', 'member.close': 'Pasim',
    'member.title': 'Salim wanpela samting long dispela wok',
    'member.intro': 'Yu laik salim wanpela tok, piksa, voice, vidio o fail? Salim long hia na admin bai lukim. Yu ken askim tu long kisim admin akses.',
    'member.name': 'Nem bilong yu', 'member.contact': 'Fon o email (bai admin i ken kontak yu)',
    'member.type': 'Yu laik salim wanem samting?',
    'member.type.post': 'Wanpela tok', 'member.type.photo': 'Wanpela piksa', 'member.type.voice': 'Wanpela voice',
    'member.type.video': 'Wanpela vidio', 'member.type.file': 'Wanpela fail (PDF, Word, Excel, PowerPoint)',
    'member.type.access': 'Mi laik kisim admin akses', 'member.type.other': 'Narapela samting',
    'member.subject': 'Hetim (yu no mas)', 'member.message': 'Tok bilong yu', 'member.file': 'Makim wanpela fail',
    'member.send': 'Salim long admin', 'member.sending': 'Salim...',
    'member.thanks': 'Tenkyu! Askim bilong yu i go pinis. Admin bai lukim.',
    'member.file.big': 'Dispela fail i bikpela tumas (antap long 25 MB). Plis makim narapela.',
    'voice.record': 'Rekotim voice', 'voice.stop': 'Stop', 'voice.again': 'Rekotim gen',
    'voice.recording': 'I rekotim... pasim Stop taim yu pinis',
    'voice.ready': 'Voice bilong yu i redi. Harim, na pasim Salim.',
    'voice.denied': 'Maikrofon i pas. Larim maikrofon long brauser bilong yu, o makim wanpela voice fail.',
    'voice.unsupported': 'Dispela fon i no inap rekotim long hia. Plis makim wanpela voice fail.',
    'voice.or': 'O makim wanpela voice fail'
  });

  // ---------- Important box on the home page (latest URGENT or pinned notice) ----------
  function loadImportant() {
    const box = $('important-box');
    if (!box) return;
    getNotices()
      .then((items) => {
        const top = items.find((item) => item.urgent) || items.find((item) => item.pinned);
        if (!top) return;
        $('important-title').textContent = top.title;
        const body = String(top.body || '').replace(/\s+/g, ' ');
        $('important-body').textContent = body.length > 140 ? body.slice(0, 139) + '\u2026' : body;
        box.classList.toggle('urgent', Boolean(top.urgent));
        box.hidden = false;
      })
      .catch(() => {});
  }

  // ---------- Member requests: post, photo, voice note, video, file or admin access ----------
  const MEMBER_TYPES = ['post', 'photo', 'voice', 'video', 'file', 'access', 'other'];
  const MEMBER_MAX_BYTES = 25 * 1024 * 1024;
  const MEMBER_ACCEPT = {
    post: 'image/*,audio/*,video/*,.pdf,.docx,.xlsx,.pptx',
    photo: 'image/*',
    voice: 'audio/*,.m4a,.mp3,.wav,.ogg,.webm,.amr',
    video: 'video/*',
    file: '.pdf,.docx,.xlsx,.pptx',
    other: 'image/*,audio/*,video/*,.pdf,.docx,.xlsx,.pptx',
    access: ''
  };

  function buildMemberForm(ministry) {
    const wrap = el('div', 'member-share');
    const openButton = el('button', 'btn btn-primary');
    openButton.type = 'button';
    const panel = el('div', 'member-panel');
    panel.hidden = true;
    const heading = el('h3');
    const intro = el('p', 'form-note');
    const form = el('form', 'public-form');
    const labelTexts = [];

    function labelled(key, control) {
      const label = el('label');
      const span = el('span');
      labelTexts.push([span, key]);
      label.appendChild(span);
      label.appendChild(control);
      return label;
    }

    const nameInput = el('input');
    nameInput.type = 'text';
    nameInput.maxLength = 60;
    nameInput.required = true;
    nameInput.value = store('church_commenter') || '';
    const contactInput = el('input');
    contactInput.type = 'text';
    contactInput.maxLength = 100;
    const typeSelect = el('select');
    const typeOptions = MEMBER_TYPES.map((type) => {
      const option = el('option');
      option.value = type;
      typeSelect.appendChild(option);
      return option;
    });
    const titleInput = el('input');
    titleInput.type = 'text';
    titleInput.maxLength = 150;
    const messageInput = el('textarea');
    messageInput.rows = 4;
    messageInput.maxLength = 3000;
    const fileInput = el('input');
    fileInput.type = 'file';

    // Voice recorder
    const voiceBox = el('div', 'voice-box');
    voiceBox.hidden = true;
    const recordButton = el('button', 'btn btn-primary');
    recordButton.type = 'button';
    const recordStatus = el('p', 'form-note');
    const preview = el('audio');
    preview.controls = true;
    preview.hidden = true;
    const voiceOr = el('p', 'form-note');
    voiceBox.appendChild(recordButton);
    voiceBox.appendChild(recordStatus);
    voiceBox.appendChild(preview);
    voiceBox.appendChild(voiceOr);

    const sendButton = el('button', 'btn btn-primary');
    sendButton.type = 'submit';
    const statusLine = el('p', 'form-error');
    statusLine.setAttribute('role', 'status');

    form.appendChild(labelled('member.name', nameInput));
    form.appendChild(labelled('member.contact', contactInput));
    form.appendChild(labelled('member.type', typeSelect));
    form.appendChild(voiceBox);
    const fileLabel = labelled('member.file', fileInput);
    form.appendChild(fileLabel);
    form.appendChild(labelled('member.subject', titleInput));
    form.appendChild(labelled('member.message', messageInput));
    form.appendChild(sendButton);
    form.appendChild(statusLine);

    panel.appendChild(heading);
    panel.appendChild(intro);
    panel.appendChild(form);
    wrap.appendChild(openButton);
    wrap.appendChild(panel);

    let recorder = null;
    let stream = null;
    let chunks = [];
    let recordedBlob = null;
    let previewUrl = null;
    let recording = false;
    let stopTimer = null;
    let sending = false;

    function paintRecordButton() {
      recordButton.textContent = recording
        ? '\u23F9 ' + t('voice.stop')
        : '\uD83C\uDF99 ' + (recordedBlob ? t('voice.again') : t('voice.record'));
      recordButton.classList.toggle('recording', recording);
    }

    function paint() {
      openButton.textContent = panel.hidden ? t('member.open') : t('member.close');
      heading.textContent = t('member.title');
      intro.textContent = t('member.intro');
      labelTexts.forEach((pair) => {
        pair[0].textContent = t(pair[1]);
      });
      typeOptions.forEach((option) => {
        option.textContent = t('member.type.' + option.value);
      });
      voiceOr.textContent = t('voice.or');
      paintRecordButton();
      if (!sending) sendButton.textContent = t('member.send');
    }

    function clearRecording() {
      recordedBlob = null;
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
      }
      preview.hidden = true;
      preview.removeAttribute('src');
      recordStatus.textContent = '';
    }

    function stopStream() {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        stream = null;
      }
    }

    function stopRecording() {
      clearTimeout(stopTimer);
      if (recorder && recording) {
        try {
          recorder.stop();
        } catch (e) {
          recording = false;
          stopStream();
          paintRecordButton();
        }
      }
    }

    function pickMime() {
      if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
      const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
      for (const option of options) {
        if (MediaRecorder.isTypeSupported(option)) return option;
      }
      return '';
    }

    function startRecording() {
      recordStatus.className = 'form-note';
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
        recordStatus.textContent = t('voice.unsupported');
        return;
      }
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((micStream) => {
          stream = micStream;
          clearRecording();
          chunks = [];
          const mime = pickMime();
          try {
            recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
          } catch (e) {
            stopStream();
            recordStatus.textContent = t('voice.unsupported');
            return;
          }
          recorder.ondataavailable = (event) => {
            if (event.data && event.data.size > 0) chunks.push(event.data);
          };
          recorder.onstop = () => {
            stopStream();
            recording = false;
            const type = (recorder && recorder.mimeType) || mime || 'audio/webm';
            if (chunks.length > 0) {
              recordedBlob = new Blob(chunks, { type: type });
              previewUrl = URL.createObjectURL(recordedBlob);
              preview.src = previewUrl;
              preview.hidden = false;
              recordStatus.className = 'form-success';
              recordStatus.textContent = t('voice.ready');
            }
            paintRecordButton();
          };
          recorder.start();
          recording = true;
          recordStatus.className = 'form-note';
          recordStatus.textContent = t('voice.recording');
          paintRecordButton();
          stopTimer = setTimeout(stopRecording, 5 * 60 * 1000);
        })
        .catch(() => {
          recordStatus.className = 'form-error';
          recordStatus.textContent = t('voice.denied');
        });
    }

    recordButton.addEventListener('click', () => {
      if (recording) stopRecording();
      else startRecording();
    });

    function applyType() {
      const type = typeSelect.value;
      voiceBox.hidden = type !== 'voice';
      voiceOr.hidden = type !== 'voice';
      fileLabel.hidden = type === 'access';
      fileInput.setAttribute('accept', MEMBER_ACCEPT[type] || '');
      if (type !== 'voice') stopRecording();
    }

    typeSelect.addEventListener('change', applyType);

    openButton.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      if (panel.hidden) stopRecording();
      paint();
    });

    function voiceFileName(blob) {
      const type = String(blob.type || '');
      if (type.indexOf('mp4') !== -1) return 'voice-note.m4a';
      if (type.indexOf('ogg') !== -1) return 'voice-note.ogg';
      return 'voice-note.webm';
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      statusLine.className = 'form-error';
      statusLine.textContent = '';
      if (recording) stopRecording();

      const type = typeSelect.value;
      const data = new FormData();
      data.append('ministry', ministry);
      data.append('req_type', type);
      data.append('name', nameInput.value);
      data.append('contact', contactInput.value);
      data.append('title', titleInput.value);
      data.append('message', messageInput.value);

      let blob = null;
      let blobName = '';
      if (type === 'voice' && recordedBlob) {
        blob = recordedBlob;
        blobName = voiceFileName(recordedBlob);
      } else if (type !== 'access' && fileInput.files[0]) {
        blob = fileInput.files[0];
        blobName = fileInput.files[0].name;
      }
      if (blob) {
        if (blob.size > MEMBER_MAX_BYTES) {
          statusLine.textContent = t('member.file.big');
          return;
        }
        data.append('attachment', blob, blobName);
      }

      sending = true;
      sendButton.disabled = true;
      sendButton.textContent = t('member.sending');

      fetch('/api/public/member-requests', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'X-Visitor-Id': getVisitorId() },
        body: data
      })
        .then((response) =>
          response
            .json()
            .catch(() => ({}))
            .then((result) => {
              if (!response.ok) throw new Error(result.error || 'Request failed (' + response.status + ')');
            })
        )
        .then(() => {
          store('church_commenter', nameInput.value.trim());
          const savedName = nameInput.value;
          form.reset();
          nameInput.value = savedName;
          clearRecording();
          applyType();
          statusLine.className = 'form-success';
          statusLine.textContent = t('member.thanks');
        })
        .catch((err) => {
          statusLine.className = 'form-error';
          statusLine.textContent = err && err.message ? err.message : t('net.error');
        })
        .then(() => {
          sending = false;
          sendButton.disabled = false;
          sendButton.textContent = t('member.send');
        });
    });

    rerenderers.push(paint);
    applyType();
    paint();
    return wrap;
  }

  function setupMemberForms() {
    document.querySelectorAll('[data-feed]').forEach((feed) => {
      feed.parentNode.insertBefore(buildMemberForm(feed.getAttribute('data-feed')), feed);
    });
  }
    // ---------- Upgrade: words ----------
  Object.assign(I18N.en, {
    'events.upcoming': 'Upcoming Events', 'events.past': 'Past Events', 'events.past.empty': 'No past events yet.',
    'event.cancelled': 'Cancelled', 'event.completed': 'Completed', 'event.back': 'Back to all events',
    'notice.back': 'Back to the notice board', 'notice.read': 'Read more', 'notice.files': 'Attachments',
    'notice.gone': 'This notice is not available.',
    'cat.all': 'All', 'cat.general': 'General', 'cat.service': 'Service', 'cat.meeting': 'Meeting',
    'cat.urgent': 'Urgent', 'cat.community': 'Community', 'cat.other': 'Other',
    'sermon.back': 'Back to all sermons', 'ministry.notfound': 'This ministry was not found.'
  });

  // ---------- Upgrade: helpers ----------
  function param(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  function fill(id, value) {
    const node = $(id);
    if (node && value) node.textContent = value;
  }

  function shortText(value, length) {
    const s = String(value || '').replace(/\s+/g, ' ');
    return s.length > length ? s.slice(0, length - 1) + '\u2026' : s;
  }

  function backLink(href, key) {
    const a = el('a', 'btn', '\u2190 ' + t(key));
    a.href = href;
    return a;
  }

  function showError(container, message) {
    container.textContent = '';
    container.appendChild(el('p', 'error-note', message));
  }

  // ---------- Upgrade: events ----------
  function eventMeta(item) {
    return (
      formatDate(item.event_date) +
      (item.event_time ? ' \u2022 ' + item.event_time : '') +
      (item.location ? ' \u2022 ' + item.location : '')
    );
  }

  function eventCard(item, full) {
    const card = el('article', 'card event-card' + (item.status === 'cancelled' ? ' cancelled' : ''));
    if (item.poster_url) {
      const img = el('img', 'event-poster');
      img.src = item.poster_url;
      img.alt = item.title;
      img.loading = 'lazy';
      card.appendChild(img);
    }
    card.appendChild(el('span', 'badge', labelFor(item.ministry)));
    if (item.status && item.status !== 'scheduled') {
      card.appendChild(el('span', 'tag tag-urgent', t('event.' + item.status)));
    }
    if (full) {
      card.appendChild(el('h2', null, item.title));
    } else {
      const head = el('h3');
      const link = el('a', null, item.title);
      link.href = '/events?id=' + item.id;
      head.appendChild(link);
      card.appendChild(head);
    }
    card.appendChild(el('p', 'meta', eventMeta(item)));
    if (item.description) card.appendChild(el('p', 'body-text', full ? item.description : shortText(item.description, 160)));
    return card;
  }

  function loadEventList(container, query, limit, emptyKey) {
    if (!container) return;
    request('GET', '/api/public/events' + query)
      .then((data) => {
        registerRenderer(() => {
          container.textContent = '';
          const items = limit ? data.items.slice(0, limit) : data.items;
          if (items.length === 0) {
            container.appendChild(el('p', 'empty', t(emptyKey || 'events.empty')));
            return;
          }
          items.forEach((item) => {
            const card = eventCard(item, false);
            container.appendChild(card);
            reveal(card);
          });
        });
      })
      .catch(() => showError(container, t('common.error')));
  }

  function loadEventDetail(id) {
    const box = $('event-detail');
    if (!box) return;
    if ($('events-lists')) $('events-lists').hidden = true;
    box.hidden = false;
    request('GET', '/api/public/events/' + encodeURIComponent(id))
      .then((data) => {
        document.title = data.item.title;
        box.textContent = '';
        box.appendChild(backLink('/events', 'event.back'));
        const card = eventCard(data.item, true);
        box.appendChild(card);
        reveal(card);
      })
      .catch((err) => showError(box, err.message));
  }

  function initEventsPage() {
    const id = param('id');
    if (id) return loadEventDetail(id);
    loadEventList($('events-upcoming'), '?when=upcoming', 0, 'events.empty');
    loadEventList($('events-past'), '?when=past', 0, 'events.past.empty');
  }

  // ---------- Upgrade: notice board ----------
  function loadNoticeDetail(id) {
    const box = $('notice-detail');
    if (!box) return;
    ['notices-list', 'notice-filters'].forEach((name) => {
      if ($(name)) $(name).hidden = true;
    });
    box.hidden = false;
    request('GET', '/api/public/notices/' + encodeURIComponent(id))
      .then((data) => {
        const item = data.item;
        document.title = item.title;
        box.textContent = '';
        box.appendChild(backLink('/notices', 'notice.back'));
        const card = el('article', 'notice notice-full' + (item.urgent ? ' urgent' : '') + (item.pinned ? ' pinned' : ''));
        const tags = el('div', 'notice-tags');
        if (item.urgent) tags.appendChild(el('span', 'tag tag-urgent', t('tag.urgent')));
        if (item.pinned) tags.appendChild(el('span', 'tag tag-pinned', '\uD83D\uDCCC ' + t('tag.pinned')));
        tags.appendChild(el('span', 'tag tag-ministry', labelFor(item.ministry)));
        if (item.category && item.category !== 'general') tags.appendChild(el('span', 'tag', t('cat.' + item.category)));
        card.appendChild(tags);
        card.appendChild(el('h2', null, item.title));
        card.appendChild(
          el('p', 'meta', formatDate(item.created_at) + (item.expires_at ? ' \u2022 ' + t('notice.until', { date: formatDate(item.expires_at) }) : ''))
        );
        card.appendChild(el('p', 'body-text', item.body));
        if (item.attachments && item.attachments.length) {
          card.appendChild(el('h3', null, t('notice.files')));
          const list = el('div', 'attachment-list');
          item.attachments.forEach((att) => {
            if (String(att.mime).indexOf('image/') === 0) {
              const img = el('img', 'attachment-img');
              img.src = att.url;
              img.alt = att.name || '';
              img.loading = 'lazy';
              list.appendChild(img);
            }
            const link = el('a', 'btn', '\uD83D\uDCCE ' + (att.name || 'File'));
            link.href = att.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            list.appendChild(link);
          });
          card.appendChild(list);
        }
        card.appendChild(buildEngage('notice', item));
        box.appendChild(card);
        reveal(card);
      })
      .catch(() => showError(box, t('notice.gone')));
  }

  function loadNoticesPage() {
    const id = param('id');
    if (id) return loadNoticeDetail(id);
    const container = $('notices-list');
    const filters = $('notice-filters');
    if (!container) return;
    let active = 'all';
    getNotices()
      .then((items) => {
        function render() {
          if (filters) {
            filters.textContent = '';
            const present = [];
            items.forEach((item) => {
              if (item.category && present.indexOf(item.category) === -1) present.push(item.category);
            });
            if (present.length > 1) {
              ['all'].concat(present).forEach((key) => {
                const button = el('button', 'filter-btn' + (key === active ? ' active' : ''), t('cat.' + key));
                button.type = 'button';
                button.addEventListener('click', () => {
                  active = key;
                  render();
                });
                filters.appendChild(button);
              });
            }
          }
          container.textContent = '';
          const shown = items.filter((item) => active === 'all' || item.category === active);
          if (shown.length === 0) {
            container.appendChild(el('p', 'empty', t('notices.empty')));
            return;
          }
          shown.forEach((item) => {
            const card = noticeCard(item);
            container.appendChild(card);
            reveal(card);
          });
        }
        registerRenderer(render);
      })
      .catch(() => showError(container, t('common.error')));
  }

  // ---------- Upgrade: sermons and evangelist ----------
  function loadSermonList(container, limit) {
    if (!container) return;
    request('GET', '/api/public/sermons')
      .then((data) => {
        registerRenderer(() => {
          container.textContent = '';
          const items = limit ? data.items.slice(0, limit) : data.items;
          if (items.length === 0) {
            container.appendChild(el('p', 'empty', t('sermons.empty')));
            return;
          }
          items.forEach((item) => {
            const card = sermonCard(item);
            container.appendChild(card);
            reveal(card);
          });
        });
      })
      .catch(() => showError(container, t('common.error')));
  }

  function loadSermonDetail(id) {
    const box = $('sermons-list');
    if (!box) return;
    request('GET', '/api/public/sermons/' + encodeURIComponent(id))
      .then((data) => {
        document.title = data.item.title;
        box.textContent = '';
        box.appendChild(backLink('/sermons', 'sermon.back'));
        box.appendChild(sermonCard(data.item));
      })
      .catch((err) => showError(box, err.message));
  }

  function loadEvangelist() {
    if (!$('evangelist-name')) return;
    request('GET', '/api/public/evangelist')
      .then((data) => {
        const p = data.item;
        fill('evangelist-name', p.name);
        fill('evangelist-title', p.title);
        fill('evangelist-bio', p.biography);
        const img = $('evangelist-photo');
        if (img && p.photo_url) {
          img.src = p.photo_url;
          img.alt = p.name || '';
          img.hidden = false;
        }
      })
      .catch(() => {});
  }

  // ---------- Upgrade: church info and ministries ----------
  function loadChurchInfo() {
    if (!$('about-intro') && !$('about-history') && !$('about-mission') && !$('about-vision')) return;
    request('GET', '/api/public/church-info')
      .then((d) => {
        fill('about-intro', d.intro);
        fill('about-history', d.history);
        fill('about-mission', d.mission);
        fill('about-vision', d.vision);
      })
      .catch(() => {});
  }

  function loadMinistries(container) {
    if (!container) return;
    request('GET', '/api/public/ministries')
      .then((data) => {
        registerRenderer(() => {
          container.textContent = '';
          data.items.forEach((item) => {
            const card = el('article', 'card ministry-card');
            const head = el('h3');
            const link = el('a', null, item.name || labelFor(item.ministry));
            link.href = '/ministry?m=' + item.ministry;
            head.appendChild(link);
            card.appendChild(head);
            card.appendChild(el('p', 'body-text', shortText(item.summary, 140) || t('min.' + item.ministry + '.d')));
            container.appendChild(card);
            reveal(card);
          });
        });
      })
      .catch(() => showError(container, t('common.error')));
  }

  function loadMinistryPage() {
    const key = param('m');
    if (['youth', 'men', 'women', 'sunday_school'].indexOf(key) === -1) {
      fill('ministry-title', t('ministry.notfound'));
      return;
    }
    sendView(key);
    request('GET', '/api/public/ministries/' + key)
      .then((data) => {
        const p = data.item;
        document.title = p.name;
        fill('ministry-title', p.name);
        fill('ministry-summary', p.summary);
        fill('ministry-leadership', p.leadership);
        fill('ministry-activities', p.activities);
        fill('ministry-meeting', p.meeting_info);
        const feed = $('ministry-feed');
        if (feed) {
          feed.setAttribute('data-feed', key);
          loadAnnouncements();
          setupMemberForms();
        }
        loadEventList($('ministry-events'), '?when=upcoming&ministry=' + key, 0, 'events.empty');
        loadGallery(key);
      })
      .catch(() => fill('ministry-title', t('ministry.notfound')));
  }
  // ---------- Start ----------
  const year = $('year');
  if (year) year.textContent = String(new Date().getFullYear());

  initTheme();
  initLanguage();
  initMenu();
  initScrollUi();
  initLightbox();
  revealExisting();
  loadUrgentBanner();

   if (PAGE === 'home') {
    loadVerseOfDay();
    loadImportant();
    loadChurchInfo();
    loadEvangelist();
    loadSermonList($('sermons-preview'), 3);
    if ($('notices-preview')) loadNoticeList($('notices-preview'), 3);
    loadEventList($('events-list'), '?when=upcoming', 3, 'events.empty');
    loadMinistries($('ministries-list'));
    if ($('verses-list')) loadVerses();
    loadAnnouncements();
  } else if (PAGE === 'about') {
    loadChurchInfo();
  } else if (PAGE === 'notices') {
    loadNoticesPage();
  } else if (PAGE === 'events') {
    initEventsPage();
  } else if (PAGE === 'sermons') {
    loadEvangelist();
    if (param('id')) loadSermonDetail(param('id'));
    else loadSermonList($('sermons-list'), 0);
  } else if (PAGE === 'ministry') {
    loadMinistryPage();
  } else if (PAGE === 'prayer') {
    initPrayerPage();
  }

  startViews();
  setupBackgrounds();
})();