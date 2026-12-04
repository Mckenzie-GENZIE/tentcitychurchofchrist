(function () {
  'use strict';

  let csrfToken = '';
  let me = null;
  let messageTimer = null;

  const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
  const MAX_AUDIO_BYTES = 30 * 1024 * 1024;

  const SECTION_LABELS = {
    home: 'Home',
    about: 'About',
    ministries: 'Ministries overview',
    events: 'Upcoming Events',
    notices: 'Notice Board',
    sermons: 'Sermons',
    verses: 'Bible Verses',
    gallery: 'Photo Gallery',
    prayer: 'Prayer Requests page',
    contact: 'Contact',
    general: 'General Announcements',
    evangelist: 'Evangelist and Sermons',
    youth: 'Youth Ministry',
    men: "Men's Ministry",
    women: "Women's Ministry",
    sunday_school: 'Sunday School',
    mothers: "Mothers' Fellowship",
    fathers: "Fathers' Fellowship"
  };

  const TYPE_LABELS = { announcement: 'announcement', notice: 'notice', photo: 'photo' };

  // ---------- Helpers (user text always goes in with textContent) ----------
  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function todayString() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function formatDate(iso) {
    const parts = String(iso).slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return String(iso);
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'long', year: 'numeric'
    });
  }

  function formatDateTime(stamp) {
    const date = new Date(String(stamp).replace(' ', 'T') + 'Z');
    if (isNaN(date.getTime())) return String(stamp);
    return date.toLocaleString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  function labelFor(key) {
    const found = me.ministries.find((m) => m.key === key);
    return found ? found.label : SECTION_LABELS[key] || key;
  }

  function plural(count, word) {
    return count + ' ' + word + (count === 1 ? '' : 's');
  }

  function showMessage(text, kind) {
    const box = $('message');
    box.textContent = text;
    box.className = 'message ' + kind;
    box.hidden = false;
    clearTimeout(messageTimer);
    if (kind === 'success') {
      messageTimer = setTimeout(() => { box.hidden = true; }, 6000);
    }
  }

  async function api(method, url, body, isForm) {
    const options = {
      method: method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json' }
    };
    if (method !== 'GET') options.headers['X-CSRF-Token'] = csrfToken;
    if (body !== undefined && body !== null) {
      if (isForm) {
        options.body = body;
      } else {
        options.headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(body);
      }
    }

    let response;
    try {
      response = await fetch(url, options);
    } catch (e) {
      throw new Error('Could not reach the server. Make sure it is still running.');
    }

    let data = null;
    try {
      data = await response.json();
    } catch (e) {
      data = null;
    }

    if (response.status === 401) {
      window.location.href = '/panel/sign-in.html';
      throw new Error('Your session has ended. Please sign in again.');
    }
    if (!response.ok) {
      throw new Error((data && data.error) || 'Something went wrong (error ' + response.status + ').');
    }
    return data;
  }

  function field(form, name) {
    return form.elements[name];
  }

  function makeButton(label, className, onClick) {
    const button = el('button', className, label);
    button.type = 'button';
    button.addEventListener('click', onClick);
    return button;
  }

  // ---------- Reusable list + form logic ----------
  function createCrud(config) {
    const form = config.form;
    const submitButton = form.querySelector('.submit-btn');
    const cancelButton = form.querySelector('.cancel-btn');
    let items = [];
    let editingId = null;

    function resetForm() {
      editingId = null;
      form.reset();
      submitButton.textContent = submitButton.dataset.label;
      cancelButton.hidden = true;
    }

    function startEdit(item) {
      editingId = item.id;
      config.fillForm(form, item);
      submitButton.textContent = 'Save changes';
      cancelButton.hidden = false;
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    async function remove(item, title) {
      if (!window.confirm('Delete "' + title + '"? This cannot be undone.')) return;
      try {
        await api('DELETE', config.endpoint + '/' + item.id);
        if (editingId === item.id) resetForm();
        showMessage('Deleted.', 'success');
        await load();
      } catch (err) {
        showMessage(err.message, 'error');
      }
    }

    function render() {
      config.list.textContent = '';
      if (items.length === 0) {
        config.list.appendChild(el('p', 'empty', config.emptyText));
        return;
      }
      items.forEach((item) => {
        const info = config.describe(item);
        const card = el('article', 'item' + (info.urgent ? ' urgent' : ''));

        const head = el('div', 'item-head');
        head.appendChild(el('h3', null, info.title));
        const badges = el('div', 'item-badges');
        (info.badges || []).forEach((badge) => badges.appendChild(el('span', 'badge ' + badge.className, badge.text)));
             badges.appendChild(
          el(
            'span',
            item.published ? 'badge badge-live' : 'badge badge-draft',
            item.status === 'archived' ? 'Archived' : item.published ? 'Published' : 'Draft'
          )
        );
        head.appendChild(badges);
        card.appendChild(head);

        card.appendChild(el('p', 'item-meta', info.meta));
        if (info.body) card.appendChild(el('p', 'item-body', info.body));
        if (info.stats) card.appendChild(el('p', 'item-stats', info.stats));

        const actions = el('div', 'item-actions');
        actions.appendChild(makeButton('Edit', 'btn btn-small', () => startEdit(item)));
        actions.appendChild(makeButton('Delete', 'btn btn-small btn-danger', () => remove(item, info.title)));
        card.appendChild(actions);

        config.list.appendChild(card);
      });
    }

    async function load() {
      try {
        const data = await api('GET', config.endpoint);
        items = data.items;
        render();
      } catch (err) {
        showMessage(err.message, 'error');
      }
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submitButton.disabled = true;
      try {
               const payload = config.readForm(form);
        let saved;
        if (editingId) {
          saved = await api('PUT', config.endpoint + '/' + editingId, payload);
          showMessage('Saved. The public website is updated.', 'success');
        } else {
          saved = await api('POST', config.endpoint, payload);
          showMessage('Added. If it is published, it now shows on the public website.', 'success');
        }
        if (config.afterSave) {
          try {
            await config.afterSave(form, saved && saved.item);
          } catch (err) {
            showMessage('Saved, but the file was not uploaded: ' + err.message, 'error');
          }
        }
        resetForm();
        await load();
      } catch (err) {
        showMessage(err.message, 'error');
      } finally {
        submitButton.disabled = false;
      }
    });

    cancelButton.addEventListener('click', resetForm);

    return { load: load };
  }

  function engagementText(item) {
    return plural(item.like_count || 0, 'like') + ' \u2022 ' + plural(item.comment_count || 0, 'comment');
  }

  const notices = createCrud({
    endpoint: '/api/admin/notices',
    form: $('notice-form'),
    list: $('notice-list'),
    emptyText: 'No notices yet. Use the form above to pin the first one to the notice board.',
      readForm: (f) => ({
      ministry: field(f, 'ministry').value,
      title: field(f, 'title').value,
      body: field(f, 'body').value,
      category: field(f, 'category').value,
      expires_at: field(f, 'expires_at').value,
      pinned: field(f, 'pinned').checked,
      urgent: field(f, 'urgent').checked,
      status: field(f, 'status').value
    }),
    fillForm: (f, item) => {
      field(f, 'ministry').value = item.ministry;
      field(f, 'title').value = item.title;
      field(f, 'body').value = item.body;
      field(f, 'category').value = item.category || 'general';
      field(f, 'expires_at').value = item.expires_at || '';
      field(f, 'pinned').checked = Boolean(item.pinned);
      field(f, 'urgent').checked = Boolean(item.urgent);
      field(f, 'status').value = item.status || (item.published ? 'published' : 'draft');
      showNoticeFiles(item);
    },
    afterSave: async (f, item) => {
      const input = $('notice-files');
      if (!item || !input.files.length) return;
      const data = new FormData();
      Array.from(input.files).forEach((file) => data.append('attachments', file));
      await api('POST', '/api/admin/notices/' + item.id + '/attachments', data, true);
      input.value = '';
    },
    describe: (item) => {
      const badges = [];
      if (item.urgent) badges.push({ text: 'URGENT', className: 'badge-urgent' });
      if (item.pinned) badges.push({ text: 'Pinned', className: 'badge-pinned' });
      if (item.expires_at && item.expires_at < todayString()) badges.push({ text: 'Expired', className: 'badge-expired' });
      return {
        title: item.title,
        urgent: Boolean(item.urgent),
        badges: badges,
        meta:
          labelFor(item.ministry) + ' \u2022 Posted ' + formatDate(item.created_at) +
          (item.expires_at ? ' \u2022 Shows until ' + formatDate(item.expires_at) : ' \u2022 No expiry date'),
        body: item.body,
        stats: engagementText(item)
      };
    }
  });

    function showNoticeFiles(item) {
    const box = $('notice-attachments');
    box.textContent = '';
    (item.attachments || []).forEach((att) => {
      const row = el('div');
      row.appendChild(el('span', null, '\uD83D\uDCCE ' + (att.name || 'File') + ' '));
      row.appendChild(
        makeButton('Remove', 'btn btn-small btn-danger', async () => {
          try {
            await api('DELETE', '/api/admin/notices/' + item.id + '/attachments/' + att.id);
            row.remove();
            showMessage('Attachment removed.', 'success');
          } catch (err) {
            showMessage(err.message, 'error');
          }
        })
      );
      box.appendChild(row);
    });
  }

  $('notice-preview-btn').addEventListener('click', () => {
    const f = $('notice-form');
    let box = $('notice-preview');
    if (!box) {
      box = el('div', 'card');
      box.id = 'notice-preview';
      $('notice-form').insertAdjacentElement('afterend', box);
    }
    box.textContent = '';
    box.appendChild(el('p', 'hint', 'Preview (not saved yet). Status: ' + field(f, 'status').value));
    box.appendChild(el('h3', null, field(f, 'title').value || '(no title)'));
    box.appendChild(el('p', 'item-meta', labelFor(field(f, 'ministry').value) + ' \u2022 ' + field(f, 'category').value));
    box.appendChild(el('p', 'item-body', field(f, 'body').value));
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  const announcements = createCrud({
    endpoint: '/api/admin/announcements',
    form: $('announcement-form'),
    list: $('announcement-list'),
    emptyText: 'No announcements yet. Use the form above to add the first one.',
    readForm: (f) => ({
      ministry: field(f, 'ministry').value,
      title: field(f, 'title').value,
      description: field(f, 'description').value,
      bible_reference: field(f, 'bible_reference').value,
      published: field(f, 'published').checked
    }),
    fillForm: (f, item) => {
      field(f, 'ministry').value = item.ministry;
      field(f, 'title').value = item.title;
      field(f, 'description').value = item.description;
      field(f, 'bible_reference').value = item.bible_reference;
      field(f, 'published').checked = Boolean(item.published);
    },
    describe: (item) => ({
      title: item.title,
      meta: labelFor(item.ministry) + ' \u2022 Posted ' + formatDate(item.created_at),
      body: item.description + (item.bible_reference ? '\n\nBible reference: ' + item.bible_reference : ''),
      stats: engagementText(item)
    })
  });

  const verses = createCrud({
    endpoint: '/api/admin/verses',
    form: $('verse-form'),
    list: $('verse-list'),
    emptyText: 'No Bible verses yet. Use the form above to add the first one.',
    readForm: (f) => ({
      ministry: field(f, 'ministry').value,
      reference: field(f, 'reference').value,
      text: field(f, 'text').value,
      published: field(f, 'published').checked
    }),
    fillForm: (f, item) => {
      field(f, 'ministry').value = item.ministry;
      field(f, 'reference').value = item.reference;
      field(f, 'text').value = item.text;
      field(f, 'published').checked = Boolean(item.published);
    },
    describe: (item) => ({
      title: item.reference,
      meta: labelFor(item.ministry),
      body: item.text
    })
  });

  const events = createCrud({
    endpoint: '/api/admin/events',
    form: $('event-form'),
    list: $('event-list'),
    emptyText: 'No events yet. Use the form above to add the first one.',
      readForm: (f) => ({
      ministry: field(f, 'ministry').value,
      title: field(f, 'title').value,
      event_date: field(f, 'event_date').value,
      event_time: field(f, 'event_time').value,
      location: field(f, 'location').value,
      description: field(f, 'description').value,
      status: field(f, 'status').value,
      published: field(f, 'published').checked
    }),
    fillForm: (f, item) => {
      field(f, 'ministry').value = item.ministry;
      field(f, 'title').value = item.title;
      field(f, 'event_date').value = item.event_date;
      field(f, 'event_time').value = item.event_time || '';
      field(f, 'location').value = item.location;
      field(f, 'description').value = item.description;
      field(f, 'status').value = item.status || 'scheduled';
      field(f, 'published').checked = Boolean(item.published);
      const box = $('event-poster-current');
      box.textContent = '';
      if (item.poster_url) {
        box.appendChild(el('span', null, 'Current poster: '));
        box.appendChild(
          makeButton('Remove poster', 'btn btn-small btn-danger', async () => {
            try {
              await api('DELETE', '/api/admin/events/' + item.id + '/poster');
              box.textContent = '';
              showMessage('Poster removed.', 'success');
            } catch (err) {
              showMessage(err.message, 'error');
            }
          })
        );
      }
    },
    afterSave: async (f, item) => {
      const input = $('event-poster');
      if (!item || !input.files.length) return;
      const data = new FormData();
      data.append('poster', input.files[0]);
      await api('POST', '/api/admin/events/' + item.id + '/poster', data, true);
      input.value = '';
      $('event-poster-current').textContent = '';
    },
    describe: (item) => ({
      title: item.title,
      badges:
        item.status && item.status !== 'scheduled'
          ? [{ text: item.status === 'cancelled' ? 'Cancelled' : 'Completed', className: 'badge-expired' }]
          : [],
      meta:
        labelFor(item.ministry) + ' \u2022 ' + formatDate(item.event_date) +
        (item.event_time ? ' \u2022 ' + item.event_time : '') +
        (item.location ? ' \u2022 ' + item.location : '') +
        (item.poster_url ? ' \u2022 Has poster' : ''),
      body: item.description
    })
  });

  // ---------- Overview ----------
  function setPrayerBadge(count) {
    const badge = $('prayer-badge');
    badge.textContent = String(count);
    badge.hidden = !count;
  }

    const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let visitorRange = 'daily';

  function shortDay(iso) {
    const p = String(iso).split('-');
    return p[2] + '/' + p[1];
  }

  function monthLabel(key) {
    const p = String(key).split('-');
    return MONTH_NAMES[Number(p[1]) - 1] + ' ' + p[0].slice(2);
  }

  function visitorRows(v, range) {
    if (range === 'weekly') {
      return v.weekly.map((r) => ({ label: shortDay(r.start), title: 'Week starting ' + formatDate(r.start), value: r.visitors }));
    }
    if (range === 'monthly') {
      return v.monthly.map((r) => ({ label: monthLabel(r.month), title: monthLabel(r.month), value: r.visitors }));
    }
    return v.daily.map((r) => ({ label: shortDay(r.day), title: formatDate(r.day), value: r.visitors }));
  }

  function drawBars(box, rows) {
    box.textContent = '';
    if (rows.every((row) => row.value === 0)) {
      box.appendChild(el('p', 'empty', 'No visitors recorded for this period yet. Open the public website to record the first visit.'));
      return;
    }
    const max = Math.max.apply(null, rows.map((row) => row.value));
    const bars = el('div', 'chart-bars');
    rows.forEach((row) => {
      const col = el('div', 'chart-col');
      col.title = row.title + ': ' + row.value;
      col.appendChild(el('span', 'chart-val', row.value ? String(row.value) : ''));
      const track = el('div', 'chart-track');
      const bar = el('span', 'chart-bar');
      bar.style.height = (row.value > 0 ? Math.max(3, Math.round((row.value / max) * 100)) : 0) + '%';
      track.appendChild(bar);
      col.appendChild(track);
      col.appendChild(el('span', 'chart-lab', row.label));
      bars.appendChild(col);
    });
    box.appendChild(bars);
  }

  function buildVisitorPanel(v) {
    let panel = $('visitor-panel');
    if (!panel) {
      panel = el('div', 'card');
      panel.id = 'visitor-panel';
      $('overview-cards').insertAdjacentElement('afterend', panel);
    }
    panel.textContent = '';
    panel.appendChild(el('h3', null, 'Website visitors'));
    panel.appendChild(
      el(
        'p',
        'hint',
        'Each browser or device is counted once per day (days follow the ' + v.timezone + ' time zone). Refreshing or moving between pages does not add visitors. Someone who clears their browser data or uses another device or browser may be counted again.'
      )
    );

    const tabs = el('div', 'range-tabs');
    const chart = el('div', 'chart');
    const note = el('p', 'hint');
    const ranges = [['daily', 'Daily (30 days)'], ['weekly', 'Weekly (12 weeks)'], ['monthly', 'Monthly (12 months)']];
    const buttons = {};

    function paint() {
      Object.keys(buttons).forEach((key) => buttons[key].classList.toggle('active', key === visitorRange));
      drawBars(chart, visitorRows(v, visitorRange));
      note.textContent =
        visitorRange === 'daily'
          ? 'Each bar is the number of different visitors that day.'
          : 'Each bar adds up the daily unique visitors, so a person who visits on three days is counted three times here.';
    }

    ranges.forEach((pair) => {
      const button = makeButton(pair[1], 'range-tab', () => {
        visitorRange = pair[0];
        paint();
      });
      buttons[pair[0]] = button;
      tabs.appendChild(button);
    });
    panel.appendChild(tabs);
    panel.appendChild(chart);
    panel.appendChild(note);

    const details = el('details', 'history');
    details.appendChild(el('summary', null, 'Daily history (latest 90 days)'));
    const list = el('div', 'history-list');
    if (v.history.length === 0) {
      list.appendChild(el('p', 'empty', 'No visitors recorded yet.'));
    }
    v.history.forEach((row) => {
      const line = el('div', 'history-row');
      line.appendChild(el('span', null, formatDate(row.day)));
      line.appendChild(el('strong', null, row.visitors + (row.visitors === 1 ? ' visitor' : ' visitors')));
      list.appendChild(line);
    });
    details.appendChild(list);
    panel.appendChild(details);

    paint();
  }

  async function loadOverview() {
    const box = $('overview-cards');
    box.textContent = '';
    box.appendChild(el('p', 'empty', 'Loading the latest numbers...'));
    try {
      const data = await api('GET', '/api/admin/overview');
      const v = data.visitors;
      box.textContent = '';

      const cards = [
        { label: 'Unique visitors today', total: v.today, sub: 'each browser or device counted once', primary: true },
        { label: 'Unique visitors this week', total: v.week, sub: 'since Monday' },
        { label: 'Unique visitors this month', total: v.month, sub: 'since the 1st' },
        { label: 'Total website visitors', total: v.total, sub: 'different browsers or devices so far' },
        { label: 'Published notices', total: data.notices.published, sub: data.notices.total + ' notices in total' },
        { label: 'Upcoming events', total: data.events.upcoming, sub: data.events.published + ' events published' },
        { label: 'Ministry sections', total: data.ministryCount, sub: 'you can manage' },
        { label: 'Announcements', total: data.announcements.total, sub: data.announcements.published + ' published' },
        { label: 'Photos', total: data.photos.total, sub: 'in the galleries' },
        { label: 'Sermons', total: data.sermons.total, sub: data.sermons.published + ' published' },
        { label: 'Bible verses', total: data.verses.total, sub: data.verses.published + ' published' },
        { label: 'Likes', total: data.likes, sub: 'from visitors' },
        { label: 'Comments', total: data.comments, sub: 'from visitors' }
      ];
      if (data.prayer) {
        cards.push({ label: 'Prayer requests', total: data.prayer.unread, sub: 'new and unread', alert: data.prayer.unread > 0 });
        setPrayerBadge(data.prayer.unread);
      }
      cards.forEach((card) => {
        const stat = el('div', 'stat' + (card.primary ? ' primary' : '') + (card.alert ? ' alert' : ''));
        stat.appendChild(el('div', 'number', String(card.total)));
        stat.appendChild(el('div', 'label', card.label));
        stat.appendChild(el('div', 'sub', card.sub));
        box.appendChild(stat);
      });

      buildVisitorPanel(v);

      // Section views are page loads, so they are labelled separately from unique visitors.


      const list = $('views-list');
      list.textContent = '';
      if (data.views.sections.length === 0) {
        list.appendChild(el('p', 'empty', 'No section views recorded yet.'));
      } else {
        const max = Math.max.apply(null, data.views.sections.map((row) => row.total));
        data.views.sections.forEach((row) => {
          const line = el('div', 'view-row');
          line.appendChild(el('span', 'view-name', SECTION_LABELS[row.section] || row.section));
          const track = el('span', 'view-track');
          const bar = el('span', 'view-bar');
          bar.style.width = Math.max(2, Math.round((row.total / max) * 100)) + '%';
          track.appendChild(bar);
          line.appendChild(track);
          line.appendChild(el('span', 'view-count', row.total + ' total \u2022 ' + row.today + ' today'));
          list.appendChild(line);
        });
      }

            const recent = $('recent-list');
      recent.textContent = '';
      if (!data.recent || data.recent.length === 0) {
        recent.appendChild(el('p', 'empty', 'No recent activity yet.'));
      }
      if (data.recent && data.recent.length > 0) {
        const rows = el('div');
        data.recent.forEach((item) => {
          const row = el('div', 'activity-row');
          row.appendChild(el('span', 'activity-time', formatDateTime(item.created_at)));
          row.appendChild(el('span', 'activity-who', item.admin_name));
          row.appendChild(el('span', null, item.summary || item.action));
          rows.appendChild(row);
        });
        recent.appendChild(rows);
      }
    } catch (err) {
      box.textContent = '';
      showMessage(err.message, 'error');
    }
  }

  // ---------- Photos ----------
  const photoForm = $('photo-form');
  const photoInput = $('photo-files');
  const previewBox = $('photo-preview');
  const photoSubmit = $('photo-submit');
  const selectedPhotos = new Set();
  let photosCache = [];
  let previewUrls = [];

  function clearPreview() {
    previewUrls.forEach((url) => URL.revokeObjectURL(url));
    previewUrls = [];
    previewBox.textContent = '';
  }

  photoInput.addEventListener('change', () => {
    clearPreview();
    const files = Array.from(photoInput.files);
    if (files.length > 10) {
      showMessage('You can upload at most 10 photos at a time.', 'error');
      photoInput.value = '';
      return;
    }
    for (const file of files) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        showMessage('"' + file.name + '" is not allowed. Only JPG, PNG, WEBP and GIF pictures can be uploaded.', 'error');
        photoInput.value = '';
        return;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        showMessage('"' + file.name + '" is bigger than 5 MB. Please choose a smaller photo.', 'error');
        photoInput.value = '';
        return;
      }
    }
    files.forEach((file) => {
      const url = URL.createObjectURL(file);
      previewUrls.push(url);
      const figure = el('figure');
      const img = el('img');
      img.src = url;
      img.alt = file.name;
      figure.appendChild(img);
      figure.appendChild(el('figcaption', null, file.name));
      previewBox.appendChild(figure);
    });
  });

  photoForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const files = Array.from(photoInput.files);
    if (files.length === 0) {
      showMessage('Please choose at least one photo first.', 'error');
      return;
    }
    const data = new FormData();
    data.append('ministry', field(photoForm, 'ministry').value);
    data.append('caption', field(photoForm, 'caption').value);
    files.forEach((file) => data.append('photos', file));

    photoSubmit.disabled = true;
    photoSubmit.textContent = 'Uploading...';
    try {
      const result = await api('POST', '/api/admin/photos', data, true);
      showMessage(plural(result.items.length, 'photo') + ' uploaded.', 'success');
      photoForm.reset();
      clearPreview();
      await loadPhotos();
    } catch (err) {
      showMessage(err.message, 'error');
    } finally {
      photoSubmit.disabled = false;
      photoSubmit.textContent = 'Upload photos';
    }
  });

  function updateBulk() {
    const count = selectedPhotos.size;
    $('photo-selected-count').textContent = count + ' selected';
    $('photo-delete-selected').disabled = count === 0;
    $('photo-select-all').checked = photosCache.length > 0 && count === photosCache.length;
  }

  $('photo-select-all').addEventListener('change', (event) => {
    selectedPhotos.clear();
    if (event.target.checked) photosCache.forEach((photo) => selectedPhotos.add(photo.id));
    renderPhotos();
  });

  $('photo-delete-selected').addEventListener('click', async () => {
    const ids = Array.from(selectedPhotos);
    if (ids.length === 0) return;
    if (!window.confirm('Delete ' + plural(ids.length, 'selected photo') + '? This cannot be undone.')) return;
    try {
      const result = await api('POST', '/api/admin/photos/delete-many', { ids: ids });
      selectedPhotos.clear();
      showMessage(plural(result.deleted, 'photo') + ' deleted.', 'success');
      await loadPhotos();
    } catch (err) {
      showMessage(err.message, 'error');
    }
  });

  function renderPhotoCard(photo) {
    const card = el('article', 'photo-card' + (selectedPhotos.has(photo.id) ? ' selected' : ''));

    const check = el('input', 'photo-select');
    check.type = 'checkbox';
    check.checked = selectedPhotos.has(photo.id);
    check.setAttribute('aria-label', 'Select this photo');
    check.addEventListener('change', () => {
      if (check.checked) selectedPhotos.add(photo.id);
      else selectedPhotos.delete(photo.id);
      card.classList.toggle('selected', check.checked);
      updateBulk();
    });
    card.appendChild(check);

    const img = el('img');
    img.src = photo.url;
    img.alt = photo.caption || 'Uploaded photo';
    img.loading = 'lazy';
    card.appendChild(img);

    const info = el('div', 'photo-info');
    const captionText = el('p', null, photo.caption || '(no caption)');
    info.appendChild(captionText);
    info.appendChild(el('p', 'item-meta', labelFor(photo.ministry) + ' \u2022 ' + engagementText(photo)));

    const editRow = el('div', 'photo-edit');
    editRow.hidden = true;
    const input = el('input');
    input.type = 'text';
    input.maxLength = 200;
    input.value = photo.caption || '';
    input.setAttribute('aria-label', 'Photo caption');
    editRow.appendChild(input);
    const editActions = el('div', 'photo-actions');
    editActions.appendChild(
      makeButton('Save', 'btn btn-small btn-primary', async () => {
        try {
          await api('PUT', '/api/admin/photos/' + photo.id, { caption: input.value });
          showMessage('Caption saved.', 'success');
          await loadPhotos();
        } catch (err) {
          showMessage(err.message, 'error');
        }
      })
    );
    editActions.appendChild(
      makeButton('Cancel', 'btn btn-small', () => {
        input.value = photo.caption || '';
        editRow.hidden = true;
        captionText.hidden = false;
      })
    );
    editRow.appendChild(editActions);
    info.appendChild(editRow);

    const actions = el('div', 'photo-actions');
    const view = el('a', 'btn btn-small', 'View');
    view.href = photo.url;
    view.target = '_blank';
    view.rel = 'noopener';
    actions.appendChild(view);
    actions.appendChild(
      makeButton('Edit caption', 'btn btn-small', () => {
        editRow.hidden = false;
        captionText.hidden = true;
        input.focus();
      })
    );
    actions.appendChild(
      makeButton('Delete', 'btn btn-small btn-danger', async () => {
        if (!window.confirm('Delete this photo? This cannot be undone.')) return;
        try {
          await api('DELETE', '/api/admin/photos/' + photo.id);
          selectedPhotos.delete(photo.id);
          showMessage('Photo deleted.', 'success');
          await loadPhotos();
        } catch (err) {
          showMessage(err.message, 'error');
        }
      })
    );
    info.appendChild(actions);
    card.appendChild(info);
    return card;
  }

  function renderPhotos() {
    const grid = $('photo-list');
    grid.textContent = '';
    if (photosCache.length === 0) {
      grid.appendChild(el('p', 'empty', 'No photos yet. Use the form above to upload the first ones.'));
    } else {
      photosCache.forEach((photo) => grid.appendChild(renderPhotoCard(photo)));
    }
    updateBulk();
  }

  async function loadPhotos() {
    try {
      const data = await api('GET', '/api/admin/photos');
      photosCache = data.items;
      const present = new Set(photosCache.map((photo) => photo.id));
      Array.from(selectedPhotos).forEach((id) => {
        if (!present.has(id)) selectedPhotos.delete(id);
      });
      renderPhotos();
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  // ---------- Sermons ----------
  const sermonForm = $('sermon-form');
  const sermonSubmit = sermonForm.querySelector('.submit-btn');
  const sermonCancel = sermonForm.querySelector('.cancel-btn');
  let sermonItems = [];
  let editingSermon = null;

  function applySermonKind() {
    const editing = Boolean(editingSermon);
    const kind = field(sermonForm, 'kind').value;
    $('sermon-kind-group').hidden = editing;
    $('sermon-audio-field').hidden = editing || kind !== 'audio';
    $('sermon-video-field').hidden = kind !== 'video';
  }

  function resetSermonForm() {
    editingSermon = null;
    sermonForm.reset();
    sermonSubmit.textContent = sermonSubmit.dataset.label;
    sermonCancel.hidden = true;
    applySermonKind();
  }

  function startSermonEdit(item) {
    editingSermon = item;
    field(sermonForm, 'ministry').value = item.ministry;
    field(sermonForm, 'title').value = item.title;
    field(sermonForm, 'speaker').value = item.speaker;
    field(sermonForm, 'sermon_date').value = item.sermon_date;
    field(sermonForm, 'kind').value = item.kind;
    field(sermonForm, 'video_url').value = item.video_url || '';
    field(sermonForm, 'description').value = item.description;
    field(sermonForm, 'published').checked = Boolean(item.published);
    sermonSubmit.textContent = 'Save changes';
    sermonCancel.hidden = false;
    applySermonKind();
    sermonForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  sermonForm.querySelectorAll('input[name="kind"]').forEach((radio) => {
    radio.addEventListener('change', applySermonKind);
  });
  sermonCancel.addEventListener('click', resetSermonForm);

  sermonForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    sermonSubmit.disabled = true;
    try {
      const kind = field(sermonForm, 'kind').value;
      if (editingSermon) {
        const payload = {
          ministry: field(sermonForm, 'ministry').value,
          title: field(sermonForm, 'title').value,
          speaker: field(sermonForm, 'speaker').value,
          sermon_date: field(sermonForm, 'sermon_date').value,
          description: field(sermonForm, 'description').value,
          published: field(sermonForm, 'published').checked
        };
        if (editingSermon.kind === 'video') payload.video_url = field(sermonForm, 'video_url').value;
        await api('PUT', '/api/admin/sermons/' + editingSermon.id, payload);
        showMessage('Saved. The public website is updated.', 'success');
      } else {
        const data = new FormData();
        data.append('ministry', field(sermonForm, 'ministry').value);
        data.append('title', field(sermonForm, 'title').value);
        data.append('speaker', field(sermonForm, 'speaker').value);
        data.append('sermon_date', field(sermonForm, 'sermon_date').value);
        data.append('description', field(sermonForm, 'description').value);
        data.append('published', field(sermonForm, 'published').checked ? 'true' : 'false');
        data.append('kind', kind);
        if (kind === 'audio') {
          const file = $('sermon-audio').files[0];
          if (!file) throw new Error('Please choose an MP3 file first.');
          if (!/\.mp3$/i.test(file.name)) throw new Error('Only MP3 audio files can be uploaded.');
          if (file.size > MAX_AUDIO_BYTES) throw new Error('The MP3 file is bigger than 30 MB. Please choose a smaller file.');
          data.append('audio', file);
        } else {
          data.append('video_url', field(sermonForm, 'video_url').value);
        }
        sermonSubmit.textContent = 'Uploading...';
        await api('POST', '/api/admin/sermons', data, true);
        showMessage('Sermon added. If it is published, it now shows on the public website.', 'success');
      }
      resetSermonForm();
      await loadSermons();
    } catch (err) {
      showMessage(err.message, 'error');
      sermonSubmit.textContent = editingSermon ? 'Save changes' : sermonSubmit.dataset.label;
    } finally {
      sermonSubmit.disabled = false;
    }
  });

  function renderSermons() {
    const list = $('sermon-list');
    list.textContent = '';
    if (sermonItems.length === 0) {
      list.appendChild(el('p', 'empty', 'No sermons yet. Use the form above to add the first one.'));
      return;
    }
    sermonItems.forEach((item) => {
      const card = el('article', 'item');
      const head = el('div', 'item-head');
      head.appendChild(el('h3', null, item.title));
      const badges = el('div', 'item-badges');
      badges.appendChild(el('span', 'badge badge-pinned', item.kind === 'audio' ? 'Audio' : 'Video'));
      badges.appendChild(
        el('span', item.published ? 'badge badge-live' : 'badge badge-draft', item.published ? 'Published' : 'Draft')
      );
      head.appendChild(badges);
      card.appendChild(head);
      card.appendChild(
        el('p', 'item-meta', labelFor(item.ministry) + (item.speaker ? ' \u2022 ' + item.speaker : '') + ' \u2022 ' + formatDate(item.sermon_date))
      );
      if (item.description) card.appendChild(el('p', 'item-body', item.description));

      if (item.kind === 'audio' && item.audio_url) {
        const audio = el('audio');
        audio.controls = true;
        audio.preload = 'none';
        audio.src = item.audio_url;
        card.appendChild(audio);
      }
      if (item.kind === 'video' && item.video_url) {
        const link = el('a', 'btn btn-small', 'Open video link');
        link.href = item.video_url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        const wrapper = el('p');
        wrapper.appendChild(link);
        card.appendChild(wrapper);
      }

      const actions = el('div', 'item-actions');
      actions.appendChild(makeButton('Edit', 'btn btn-small', () => startSermonEdit(item)));
      actions.appendChild(
        makeButton('Delete', 'btn btn-small btn-danger', async () => {
          if (!window.confirm('Delete "' + item.title + '"? This cannot be undone.')) return;
          try {
            await api('DELETE', '/api/admin/sermons/' + item.id);
            if (editingSermon && editingSermon.id === item.id) resetSermonForm();
            showMessage('Deleted.', 'success');
            await loadSermons();
          } catch (err) {
            showMessage(err.message, 'error');
          }
        })
      );
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  async function loadSermons() {
    try {
      const data = await api('GET', '/api/admin/sermons');
      sermonItems = data.items;
      renderSermons();
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  // ---------- Visitor comments ----------
  async function loadComments() {
    const list = $('comment-list');
    try {
      const data = await api('GET', '/api/admin/comments');
      list.textContent = '';
      if (data.items.length === 0) {
        list.appendChild(el('p', 'empty', 'No visitor comments yet.'));
        return;
      }
      data.items.forEach((item) => {
        const card = el('article', 'item');
        const head = el('div', 'item-head');
        head.appendChild(el('h3', null, item.name));
        card.appendChild(head);
        const target = item.target_label ? ' "' + item.target_label + '"' : '';
        card.appendChild(
          el('p', 'item-meta', 'On ' + (TYPE_LABELS[item.target_type] || 'item') + target + ' \u2022 ' + labelFor(item.ministry) + ' \u2022 ' + formatDateTime(item.created_at))
        );
        card.appendChild(el('p', 'item-body', item.body));
        const actions = el('div', 'item-actions');
        actions.appendChild(
          makeButton('Delete comment', 'btn btn-small btn-danger', async () => {
            if (!window.confirm('Delete this comment? This cannot be undone.')) return;
            try {
              await api('DELETE', '/api/admin/comments/' + item.id);
              showMessage('Comment deleted.', 'success');
              await loadComments();
            } catch (err) {
              showMessage(err.message, 'error');
            }
          })
        );
        card.appendChild(actions);
        list.appendChild(card);
      });
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  // ---------- Prayer requests ----------
  async function setPrayerStatus(item, status) {
    try {
      await api('PUT', '/api/admin/prayer-requests/' + item.id, { status: status });
      await loadPrayer();
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  async function loadPrayer() {
    const list = $('prayer-list');
    try {
      const data = await api('GET', '/api/admin/prayer-requests');
      list.textContent = '';
      setPrayerBadge(data.items.filter((item) => item.status === 'new').length);
      if (data.items.length === 0) {
        list.appendChild(el('p', 'empty', 'No prayer requests yet.'));
        return;
      }
      data.items.forEach((item) => {
        const card = el('article', 'item');
        const head = el('div', 'item-head');
        head.appendChild(el('h3', null, item.name));
        const badges = el('div', 'item-badges');
        badges.appendChild(el('span', 'badge badge-' + item.status, item.status.charAt(0).toUpperCase() + item.status.slice(1)));
        head.appendChild(badges);
        card.appendChild(head);
        card.appendChild(
          el('p', 'item-meta', formatDateTime(item.created_at) + (item.contact ? ' \u2022 Contact: ' + item.contact : ''))
        );
        card.appendChild(el('p', 'item-body', item.message));

        const actions = el('div', 'item-actions');
        if (item.status !== 'read') actions.appendChild(makeButton('Mark as read', 'btn btn-small', () => setPrayerStatus(item, 'read')));
        if (item.status !== 'archived') actions.appendChild(makeButton('Archive', 'btn btn-small', () => setPrayerStatus(item, 'archived')));
        if (item.status !== 'new') actions.appendChild(makeButton('Mark as new', 'btn btn-small', () => setPrayerStatus(item, 'new')));
        actions.appendChild(
          makeButton('Delete', 'btn btn-small btn-danger', async () => {
            if (!window.confirm('Delete this prayer request? This cannot be undone.')) return;
            try {
              await api('DELETE', '/api/admin/prayer-requests/' + item.id);
              showMessage('Prayer request deleted.', 'success');
              await loadPrayer();
            } catch (err) {
              showMessage(err.message, 'error');
            }
          })
        );
        card.appendChild(actions);
        list.appendChild(card);
      });
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  // ---------- Activity log ----------
  async function loadActivity() {
    const list = $('activity-list');
    try {
      const data = await api('GET', '/api/admin/activity');
      list.textContent = '';
      if (data.items.length === 0) {
        const empty = el('p', 'empty', 'Nothing has been logged yet.');
        list.appendChild(empty);
        return;
      }
      data.items.forEach((item) => {
        const row = el('div', 'activity-row');
        row.appendChild(el('span', 'activity-time', formatDateTime(item.created_at)));
        row.appendChild(el('span', 'activity-who', item.admin_name));
        row.appendChild(el('span', null, item.summary || item.action));
        list.appendChild(row);
      });
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  // ---------- Change password ----------
  const passwordForm = $('password-form');
  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const current = field(passwordForm, 'current_password').value;
    const next = field(passwordForm, 'new_password').value;
    const confirm = field(passwordForm, 'confirm_password').value;
    if (next.length < 10) {
      showMessage('The new password must be at least 10 characters long.', 'error');
      return;
    }
    if (next !== confirm) {
      showMessage('The two new passwords are different. Please type them again.', 'error');
      return;
    }
    const button = $('password-submit');
    button.disabled = true;
    try {
      await api('POST', '/api/admin/change-password', { current_password: current, new_password: next });
      passwordForm.reset();
      showMessage('Your password was changed. Other devices that were signed in have been signed out.', 'success');
    } catch (err) {
      showMessage(err.message, 'error');
    } finally {
      button.disabled = false;
    }
  });

   // ---------- Ministry pages, evangelist profile, church history ----------
  function labelledField(labelText, control) {
    const label = el('label');
    label.appendChild(document.createTextNode(labelText));
    label.appendChild(control);
    return label;
  }

  function textInput(value, max) {
    const input = el('input');
    input.type = 'text';
    input.maxLength = max;
    input.value = value || '';
    return input;
  }

  function textBox(value, max, rows) {
    const area = el('textarea');
    area.rows = rows || 4;
    area.maxLength = max;
    area.value = value || '';
    return area;
  }

  async function loadMinistryPages() {
    const root = $('tab-ministries');
    root.textContent = '';
    root.appendChild(el('h2', null, 'Ministry Pages'));
    root.appendChild(
      el('p', 'hint', 'Edit the information, leadership and activities shown on each ministry page. Announcements, events and photos for a ministry are added in their own tabs by choosing that ministry.')
    );
    try {
      const data = await api('GET', '/api/admin/ministry-profiles');
      data.items.forEach((item) => {
        const form = el('form', 'card form');
        form.appendChild(el('h3', null, item.name || labelFor(item.ministry)));
        const name = textInput(item.name, 80);
        name.required = true;
        const summary = textBox(item.summary, 3000, 5);
        const leadership = textBox(item.leadership, 3000, 4);
        const activities = textBox(item.activities, 3000, 4);
        const meeting = textInput(item.meeting_info, 500);
        form.appendChild(labelledField('Ministry name', name));
        form.appendChild(labelledField('Information', summary));
        form.appendChild(labelledField('Leadership', leadership));
        form.appendChild(labelledField('Activities', activities));
        form.appendChild(labelledField('Meeting information (day, time, place)', meeting));
        const actions = el('div', 'form-actions');
        const save = el('button', 'btn btn-primary', 'Save ' + (item.name || 'ministry'));
        save.type = 'submit';
        actions.appendChild(save);
        form.appendChild(actions);
        form.addEventListener('submit', async (event) => {
          event.preventDefault();
          save.disabled = true;
          try {
            await api('PUT', '/api/admin/ministry-profiles/' + item.ministry, {
              name: name.value,
              summary: summary.value,
              leadership: leadership.value,
              activities: activities.value,
              meeting_info: meeting.value
            });
            showMessage('Saved. The ministry page is updated.', 'success');
          } catch (err) {
            showMessage(err.message, 'error');
          } finally {
            save.disabled = false;
          }
        });
        root.appendChild(form);
      });
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  async function loadEvangelistPage() {
    const root = $('tab-evangelist');
    root.textContent = '';
    root.appendChild(el('h2', null, 'Evangelist Profile'));
    try {
      const data = await api('GET', '/api/admin/evangelist-profile');
      const p = data.item;
      const form = el('form', 'card form');
      if (p.photo_url) {
        const img = el('img', 'evangelist-current');
        img.src = p.photo_url;
        img.alt = p.name || 'Evangelist';
        form.appendChild(img);
      }
      const name = textInput(p.name, 100);
      name.required = true;
      const title = textInput(p.title, 100);
      const bio = textBox(p.biography, 6000, 8);
      const photo = el('input');
      photo.type = 'file';
      photo.accept = 'image/jpeg,image/png,image/webp,image/gif';
      form.appendChild(labelledField('Name', name));
      form.appendChild(labelledField('Title (for example: Evangelist)', title));
      form.appendChild(labelledField('Biography', bio));
      form.appendChild(labelledField('Photograph (JPG, PNG, WEBP or GIF, 5 MB)', photo));
      const actions = el('div', 'form-actions');
      const save = el('button', 'btn btn-primary', 'Save profile');
      save.type = 'submit';
      actions.appendChild(save);
      form.appendChild(actions);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        save.disabled = true;
        try {
          await api('PUT', '/api/admin/evangelist-profile', {
            name: name.value,
            title: title.value,
            biography: bio.value
          });
          if (photo.files.length) {
            if (photo.files[0].size > MAX_PHOTO_BYTES) throw new Error('The photograph is bigger than 5 MB.');
            const body = new FormData();
            body.append('photo', photo.files[0]);
            await api('POST', '/api/admin/evangelist-profile/photo', body, true);
          }
          showMessage('Saved. The public website is updated.', 'success');
          await loadEvangelistPage();
        } catch (err) {
          showMessage(err.message, 'error');
        } finally {
          save.disabled = false;
        }
      });
      root.appendChild(form);
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  async function loadChurchInfoPage() {
    const root = $('tab-churchinfo');
    root.textContent = '';
    root.appendChild(el('h2', null, 'Church History'));
    root.appendChild(el('p', 'hint', 'This text shows in the About section of the home page.'));
    try {
      const d = await api('GET', '/api/admin/church-info');
      const form = el('form', 'card form');
      const intro = textBox(d.intro, 3000, 4);
      const history = textBox(d.history, 10000, 10);
      const mission = textBox(d.mission, 2000, 3);
      const vision = textBox(d.vision, 2000, 3);
      form.appendChild(labelledField('Church introduction', intro));
      form.appendChild(labelledField('Church history', history));
      form.appendChild(labelledField('Mission', mission));
      form.appendChild(labelledField('Vision', vision));
      const actions = el('div', 'form-actions');
      const save = el('button', 'btn btn-primary', 'Save church information');
      save.type = 'submit';
      actions.appendChild(save);
      form.appendChild(actions);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        save.disabled = true;
        try {
          await api('PUT', '/api/admin/church-info', {
            intro: intro.value,
            history: history.value,
            mission: mission.value,
            vision: vision.value
          });
          showMessage('Saved. The About section is updated.', 'success');
        } catch (err) {
          showMessage(err.message, 'error');
        } finally {
          save.disabled = false;
        }
      });
      root.appendChild(form);
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  // ---------- Tabs and sidebar ----------
  const loaders = {
    overview: loadOverview,
    notices: () => notices.load(),
    announcements: () => announcements.load(),
    photos: loadPhotos,
    sermons: loadSermons,
    verses: () => verses.load(),
    events: () => events.load(),
    comments: loadComments,
    prayer: loadPrayer,
       activity: loadActivity,
    ministries: loadMinistryPages,
    evangelist: loadEvangelistPage,
    churchinfo: loadChurchInfoPage,
    password: () => {}
  };

  function setSidebar(open) {
    document.body.classList.toggle('sidebar-open', open);
    $('sidebar-toggle').setAttribute('aria-expanded', String(open));
  }

  function showTab(name) {
    document.querySelectorAll('.tab-button').forEach((button) => {
      button.classList.toggle('active', button.dataset.tab === name);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.hidden = panel.id !== 'tab-' + name;
    });
    setSidebar(false);
    window.scrollTo({ top: 0 });
        if (loaders[name]) loaders[name]();
    document.dispatchEvent(new CustomEvent('panel:tab', { detail: { name: name } }));
  }

  // ---------- Start ----------
  async function init() {
    try {
      me = await api('GET', '/api/admin/me');
    } catch (err) {
      $('welcome').textContent = err.message;
      return;
    }
    csrfToken = me.csrfToken;

    $('welcome').textContent = 'Welcome, ' + me.fullName + '!';
    $('role-info').textContent =
      'Role: ' + me.roleLabel + ' \u2022 Ministries you manage: ' + me.ministries.map((m) => m.label).join(', ');

    $('tab-button-prayer').hidden = !me.canReadPrayer;
       $('tab-button-activity').hidden = !me.canViewActivity;
    document.querySelector('[data-tab="ministries"]').hidden = !(me.mainMinistries && me.mainMinistries.length);
    document.querySelector('[data-tab="evangelist"]').hidden = !me.canManageEvangelist;
    document.querySelector('[data-tab="churchinfo"]').hidden = !me.canEditChurchInfo;

    document.querySelectorAll('.ministry-select').forEach((select) => {
      me.ministries.forEach((ministry) => {
        const option = document.createElement('option');
        option.value = ministry.key;
        option.textContent = ministry.label;
        select.appendChild(option);
      });
    });

    document.querySelectorAll('.tab-button').forEach((button) => {
      button.addEventListener('click', () => showTab(button.dataset.tab));
    });

    $('sidebar-toggle').addEventListener('click', () => {
      setSidebar(!document.body.classList.contains('sidebar-open'));
    });
    document.querySelector('.content').addEventListener('click', () => {
      if (document.body.classList.contains('sidebar-open')) setSidebar(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') setSidebar(false);
    });

    $('logout-button').addEventListener('click', async () => {
      try {
        await api('POST', '/api/admin/logout');
      } catch (err) {
        // Even if this fails, leave the dashboard.
      }
      window.location.href = '/panel/sign-in.html';
    });

    applySermonKind();
    showTab('overview');
  }

  init();
})();