(function () {
  'use strict';

  let me = null;
  let csrfToken = '';
  let messageTimer = null;
  let lastUnread = null;
  let pushOn = false;
  let pushCanToggle = false;
  let requestItems = [];
  let verseList = [];
  const baseTitle = document.title;

  const KIND_LABELS = { comment: 'Comment', prayer: 'Prayer request', request: 'Member request' };
  const TYPE_LABELS = {
    post: 'Post',
    photo: 'Photo',
    voice: 'Voice note',
    video: 'Video',
    file: 'File',
    access: 'Admin access request',
    other: 'Message'
  };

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

  function makeButton(label, className, onClick) {
    const button = el('button', className, label);
    button.type = 'button';
    button.addEventListener('click', onClick);
    return button;
  }

  function formatDateTime(stamp) {
    const date = new Date(String(stamp).replace(' ', 'T') + 'Z');
    if (isNaN(date.getTime())) return String(stamp);
    return date.toLocaleString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  function labelFor(key) {
    const found = me && me.ministries.find((m) => m.key === key);
    return found ? found.label : key;
  }

  function showMessage(text, kind) {
    const box = $('message');
    if (!box) return;
    box.textContent = text;
    box.className = 'message ' + kind;
    box.hidden = false;
    clearTimeout(messageTimer);
    if (kind === 'success') {
      messageTimer = setTimeout(() => { box.hidden = true; }, 6000);
    }
  }

  async function api(method, url, body) {
    const options = {
      method: method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json' }
    };
    if (method !== 'GET') options.headers['X-CSRF-Token'] = csrfToken;
    if (body !== undefined && body !== null) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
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

  function openTab(name) {
    const button = document.querySelector('.tab-button[data-tab="' + name + '"]');
    if (button && !button.hidden) button.click();
  }

  // ---------- Counts, bell and badges ----------
  function setBadge(id, count) {
    const badge = $(id);
    if (!badge) return;
    badge.textContent = String(count);
    badge.hidden = !count;
  }

  async function refreshCounts(announce) {
    try {
      const data = await api('GET', '/api/admin/counts');
      setBadge('notif-badge', data.notifications);
      setBadge('requests-badge', data.requests);
      setBadge('bell-count', data.notifications);
      document.title = (data.notifications ? '(' + data.notifications + ') ' : '') + baseTitle;
      if (announce && lastUnread !== null && data.notifications > lastUnread) {
        showMessage('You have a new notification. Tap the bell to see it.', 'success');
      }
      lastUnread = data.notifications;
    } catch (e) {
      // Ignore: it will try again in 30 seconds.
    }
  }

  function addBell() {
    const actions = document.querySelector('.topbar-actions');
    if (!actions) return;
    const bell = el('button', 'bell');
    bell.type = 'button';
    bell.setAttribute('aria-label', 'Notifications');
    bell.appendChild(document.createTextNode('\uD83D\uDD14'));
    const count = el('span', 'bell-count');
    count.id = 'bell-count';
    count.hidden = true;
    bell.appendChild(count);
    bell.addEventListener('click', () => openTab('notifications'));
    actions.insertBefore(bell, actions.firstChild);
  }

  // ---------- Phone notifications ----------
  function urlBase64ToUint8Array(base64) {
    const padding = '='.repeat((4 - (base64.length % 4)) % 4);
    const normal = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = window.atob(normal);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function pushSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  async function refreshPushStatus() {
    const statusEl = $('push-status');
    const button = $('push-button');
    if (!statusEl || !button) return;
    pushCanToggle = false;
    pushOn = false;
    button.disabled = true;
    try {
      const info = await api('GET', '/api/admin/push/public-key');
      if (!info.enabled) {
        statusEl.textContent = 'Phone notifications are not available on this server. You will still see notifications here on the website.';
        button.textContent = 'Not available';
        return;
      }
      if (!pushSupported()) {
        statusEl.textContent =
          'This browser cannot show phone notifications. On an iPhone: open this page in Safari, tap Share, choose "Add to Home Screen", then open the dashboard from the Home Screen icon and come back here.';
        button.textContent = 'Not available';
        return;
      }
      if (Notification.permission === 'denied') {
        statusEl.textContent = 'Notifications are blocked for this website. Allow them in your browser or phone settings, then reload this page.';
        button.textContent = 'Blocked';
        return;
      }
      let sub = null;
      const reg = await navigator.serviceWorker.getRegistration('/panel/');
      if (reg) sub = await reg.pushManager.getSubscription();
      pushOn = Boolean(sub && info.subscribed);
      pushCanToggle = true;
      statusEl.textContent = pushOn
        ? 'Phone notifications are ON for this device. You will be told straight away when someone comments, sends a prayer request, or sends a request to a ministry you manage.'
        : 'Phone notifications are OFF for this device. Turn them on to be told straight away when someone comments or sends a request.';
      button.textContent = pushOn ? 'Turn off phone notifications' : 'Turn on phone notifications';
      button.disabled = false;
    } catch (err) {
      statusEl.textContent = err.message;
      button.textContent = 'Not available';
    }
  }

  async function enablePush() {
    // Ask for permission FIRST: phones only allow this right after a tap.
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      throw new Error('Notifications were not allowed. Allow them in your browser or phone settings and try again.');
    }
    const info = await api('GET', '/api/admin/push/public-key');
    await navigator.serviceWorker.register('/panel/sw.js', { scope: '/panel/' });
    await navigator.serviceWorker.ready;
    const reg = await navigator.serviceWorker.getRegistration('/panel/');
    if (!reg) throw new Error('Could not start the notification helper. Please reload the page and try again.');
    const old = await reg.pushManager.getSubscription();
    if (old) {
      try {
        await old.unsubscribe();
      } catch (e) {
        // Carry on with a fresh subscription.
      }
    }
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(info.publicKey)
    });
    await api('POST', '/api/admin/push/subscribe', sub.toJSON());
  }

  async function disablePush() {
    const reg = await navigator.serviceWorker.getRegistration('/panel/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      try {
        await api('POST', '/api/admin/push/unsubscribe', { endpoint: sub.endpoint });
      } catch (e) {
        // Still remove it from this phone.
      }
      await sub.unsubscribe();
    }
  }

  async function togglePush() {
    if (!pushCanToggle) return;
    $('push-button').disabled = true;
    try {
      if (pushOn) {
        await disablePush();
        showMessage('Phone notifications are off for this device.', 'success');
      } else {
        await enablePush();
        showMessage('Phone notifications are on. You will get a buzz when something new arrives.', 'success');
      }
    } catch (err) {
      showMessage(err.message, 'error');
    }
    await refreshPushStatus();
  }

  // ---------- Notifications tab ----------
  function buildNotificationsTab() {
    const root = $('tab-notifications');
    root.textContent = '';
    root.appendChild(el('h2', null, 'Notifications'));

    const phone = el('div', 'card');
    phone.appendChild(el('h3', null, 'Phone notifications'));
    const statusEl = el('p', 'hint', 'Checking...');
    statusEl.id = 'push-status';
    phone.appendChild(statusEl);
    const pushButton = makeButton('Please wait...', 'btn btn-primary', togglePush);
    pushButton.id = 'push-button';
    pushButton.disabled = true;
    phone.appendChild(pushButton);
    root.appendChild(phone);

    const bar = el('div', 'bulk-bar');
    bar.appendChild(
      makeButton('Mark all as read', 'btn btn-small', async () => {
        try {
          await api('POST', '/api/admin/notifications/read-all');
          await loadNotifications();
        } catch (err) {
          showMessage(err.message, 'error');
        }
      })
    );
    bar.appendChild(
      makeButton('Clear read notifications', 'btn btn-small btn-danger', async () => {
        try {
          await api('POST', '/api/admin/notifications/clear-read');
          await loadNotifications();
        } catch (err) {
          showMessage(err.message, 'error');
        }
      })
    );
    root.appendChild(bar);

    const list = el('div', 'item-list');
    list.id = 'notification-list';
    root.appendChild(list);
  }

  async function loadNotifications() {
    const list = $('notification-list');
    if (!list) return;
    try {
      const data = await api('GET', '/api/admin/notifications');
      list.textContent = '';
      if (data.items.length === 0) {
        list.appendChild(el('p', 'empty', 'No notifications yet. When a visitor comments or sends a request, it will show here.'));
      }
      data.items.forEach((item) => {
        const card = el('article', 'item' + (item.is_read ? '' : ' unread'));
        const head = el('div', 'item-head');
        head.appendChild(el('h3', null, item.title));
        const badges = el('div', 'item-badges');
        badges.appendChild(el('span', 'badge badge-pinned', KIND_LABELS[item.kind] || 'Notice'));
        if (!item.is_read) badges.appendChild(el('span', 'badge badge-new', 'New'));
        head.appendChild(badges);
        card.appendChild(head);
        card.appendChild(el('p', 'item-meta', formatDateTime(item.created_at)));
        if (item.body) card.appendChild(el('p', 'item-body', item.body));

        const actions = el('div', 'item-actions');
        if (item.tab) {
          actions.appendChild(
            makeButton('Open', 'btn btn-small btn-primary', async () => {
              try {
                await api('POST', '/api/admin/notifications/' + item.id + '/read');
              } catch (err) {
                // Opening still works.
              }
              openTab(item.tab);
            })
          );
        }
        if (!item.is_read) {
          actions.appendChild(
            makeButton('Mark as read', 'btn btn-small', async () => {
              try {
                await api('POST', '/api/admin/notifications/' + item.id + '/read');
                await loadNotifications();
              } catch (err) {
                showMessage(err.message, 'error');
              }
            })
          );
        }
        card.appendChild(actions);
        list.appendChild(card);
      });
      refreshCounts(false);
      refreshPushStatus();
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  // ---------- Member requests tab ----------
  function buildRequestsTab() {
    const root = $('tab-requests');
    root.textContent = '';
    root.appendChild(el('h2', null, 'Member Requests'));
    root.appendChild(
      el('p', 'hint', 'Members send posts, photos, voice notes, videos and files from their ministry section. Photos and posts can be published with one tap. Other files stay private: you can open or download them here.')
    );

    const filterBar = el('div', 'bulk-bar');
    const filterLabel = el('label', 'check');
    filterLabel.appendChild(document.createTextNode('Show '));
    const select = el('select');
    select.id = 'request-filter';
    [['all', 'All requests'], ['new', 'New only'], ['approved', 'Approved'], ['rejected', 'Rejected']].forEach((pair) => {
      const option = el('option', null, pair[1]);
      option.value = pair[0];
      select.appendChild(option);
    });
    select.addEventListener('change', renderRequests);
    filterLabel.appendChild(select);
    filterBar.appendChild(filterLabel);
    root.appendChild(filterBar);

    const list = el('div', 'item-list');
    list.id = 'request-list';
    root.appendChild(list);
  }

  function mediaFor(item) {
    if (!item.has_file) return null;
    const box = el('div', 'req-media-box');
    if (item.file_category === 'image') {
      const img = el('img', 'req-media');
      img.src = item.file_url;
      img.alt = item.file_name;
      img.loading = 'lazy';
      box.appendChild(img);
    } else if (item.file_category === 'audio') {
      const audio = el('audio');
      audio.controls = true;
      audio.preload = 'none';
      audio.src = item.file_url;
      box.appendChild(audio);
    } else if (item.file_category === 'video') {
      const video = el('video', 'req-media');
      video.controls = true;
      video.preload = 'metadata';
      video.setAttribute('playsinline', '');
      video.src = item.file_url;
      box.appendChild(video);
    }
    const link = el('a', 'btn btn-small', (item.file_category === 'doc' ? 'Download ' : 'Open ') + item.file_name);
    link.href = item.file_url;
    link.target = '_blank';
    link.rel = 'noopener';
    if (item.file_category === 'doc') link.setAttribute('download', item.file_name);
    box.appendChild(link);
    return box;
  }

  async function approveRequest(item) {
    try {
      const result = await api('POST', '/api/admin/member-requests/' + item.id + '/approve');
      if (result.published === 'announcement') showMessage('Approved and published as an announcement on the website.', 'success');
      else if (result.published === 'photo') showMessage('Approved and added to the photo gallery.', 'success');
      else showMessage('Approved.', 'success');
      await loadRequests();
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  async function rejectRequest(item) {
    try {
      await api('POST', '/api/admin/member-requests/' + item.id + '/reject');
      showMessage('Rejected.', 'success');
      await loadRequests();
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  async function deleteRequest(item) {
    if (!window.confirm('Delete this request and its file? This cannot be undone.')) return;
    try {
      await api('DELETE', '/api/admin/member-requests/' + item.id);
      showMessage('Deleted.', 'success');
      await loadRequests();
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  function renderRequests() {
    const list = $('request-list');
    if (!list) return;
    const filter = $('request-filter').value;
    const shown = requestItems.filter((item) => filter === 'all' || item.status === filter);
    list.textContent = '';
    if (shown.length === 0) {
      list.appendChild(el('p', 'empty', 'No requests here yet. When a member sends something from a ministry section, it shows up here.'));
      return;
    }
    shown.forEach((item) => {
      const card = el('article', 'item' + (item.status === 'new' ? ' unread' : ''));
      const head = el('div', 'item-head');
      head.appendChild(el('h3', null, (TYPE_LABELS[item.req_type] || 'Request') + ' from ' + item.name));
      const badges = el('div', 'item-badges');
      if (item.status === 'new') badges.appendChild(el('span', 'badge badge-new', 'New'));
      else if (item.status === 'approved') badges.appendChild(el('span', 'badge badge-read', 'Approved'));
      else badges.appendChild(el('span', 'badge badge-archived', 'Rejected'));
      head.appendChild(badges);
      card.appendChild(head);

      card.appendChild(
        el('p', 'item-meta', labelFor(item.ministry) + ' \u2022 ' + formatDateTime(item.created_at) + (item.contact ? ' \u2022 Contact: ' + item.contact : ''))
      );
      if (item.title) card.appendChild(el('p', 'item-body req-title', item.title));
      if (item.message) card.appendChild(el('p', 'item-body', item.message));
      if (item.req_type === 'access') {
        card.appendChild(
          el('p', 'hint', 'This member is asking for admin access. Contact them, agree what they may post, and ask the Super Admin to add them as an admin.')
        );
      }
      const media = mediaFor(item);
      if (media) card.appendChild(media);

      const actions = el('div', 'item-actions');
      if (item.status !== 'approved') {
        let label = 'Approve';
        if (item.req_type === 'post') label = 'Approve and publish as announcement';
        if (item.req_type === 'photo') label = 'Approve and add to gallery';
        actions.appendChild(makeButton(label, 'btn btn-small btn-primary', () => approveRequest(item)));
      }
      if (item.status !== 'rejected') {
        actions.appendChild(makeButton('Reject', 'btn btn-small', () => rejectRequest(item)));
      }
      actions.appendChild(makeButton('Delete', 'btn btn-small btn-danger', () => deleteRequest(item)));
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  async function loadRequests() {
    try {
      const data = await api('GET', '/api/admin/member-requests');
      requestItems = data.items;
      renderRequests();
      refreshCounts(false);
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  // ---------- Main Bible verse tab (Super Admin and Evangelist Admin) ----------
  function buildMainVerseTab() {
    const root = $('tab-mainverse');
    root.textContent = '';
    root.appendChild(el('h2', null, 'Main Bible Verse'));
    root.appendChild(el('p', 'hint', 'This verse shows at the top of the home page.'));

    const form = el('form', 'card form');
    form.id = 'mv-form';

    const manualLabel = el('label', 'check');
    const manualRadio = el('input');
    manualRadio.type = 'radio';
    manualRadio.name = 'mode';
    manualRadio.value = 'manual';
    manualLabel.appendChild(manualRadio);
    manualLabel.appendChild(document.createTextNode(' Manual: I choose the verse myself'));
    const autoLabel = el('label', 'check');
    const autoRadio = el('input');
    autoRadio.type = 'radio';
    autoRadio.name = 'mode';
    autoRadio.value = 'auto';
    autoLabel.appendChild(autoRadio);
    autoLabel.appendChild(document.createTextNode(' Auto: show a different verse every day from the published Bible Verses'));
    form.appendChild(manualLabel);
    form.appendChild(autoLabel);

    const manualBox = el('div');
    manualBox.id = 'mv-manual';

    const pickLabel = el('label');
    pickLabel.appendChild(document.createTextNode('Pick from the published Bible Verses (optional)'));
    const pick = el('select');
    pick.id = 'mv-pick';
    pickLabel.appendChild(pick);
    manualBox.appendChild(pickLabel);

    const refLabel = el('label');
    refLabel.appendChild(document.createTextNode('Reference'));
    const refInput = el('input');
    refInput.type = 'text';
    refInput.name = 'reference';
    refInput.maxLength = 100;
    refLabel.appendChild(refInput);
    manualBox.appendChild(refLabel);

    const textLabel = el('label');
    textLabel.appendChild(document.createTextNode('Verse text'));
    const textInput = el('textarea');
    textInput.name = 'text';
    textInput.rows = 4;
    textInput.maxLength = 600;
    textLabel.appendChild(textInput);
    manualBox.appendChild(textLabel);
    form.appendChild(manualBox);

    const autoNote = el(
      'p',
      'hint',
      'In Auto mode the website uses your published Bible Verses (add them in the Bible Verses tab). If there are none, the verse saved in Manual mode is shown.'
    );
    autoNote.id = 'mv-auto-note';
    form.appendChild(autoNote);

    const actions = el('div', 'form-actions');
    const save = el('button', 'btn btn-primary', 'Save main verse');
    save.type = 'submit';
    actions.appendChild(save);
    form.appendChild(actions);
    root.appendChild(form);

    const previewCard = el('div', 'card');
    previewCard.appendChild(el('h3', null, 'Showing on the website now'));
    const quote = el('blockquote', 'mv-quote');
    quote.id = 'mv-preview-text';
    const ref = el('p', 'mv-ref');
    ref.id = 'mv-preview-ref';
    previewCard.appendChild(quote);
    previewCard.appendChild(ref);
    root.appendChild(previewCard);

    function applyMode() {
      const mode = form.elements['mode'].value;
      manualBox.hidden = mode === 'auto';
      autoNote.hidden = mode !== 'auto';
    }
    manualRadio.addEventListener('change', applyMode);
    autoRadio.addEventListener('change', applyMode);

    pick.addEventListener('change', () => {
      const chosen = verseList.find((verse) => String(verse.id) === pick.value);
      if (!chosen) return;
      refInput.value = chosen.reference;
      textInput.value = chosen.text;
      manualRadio.checked = true;
      applyMode();
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      save.disabled = true;
      try {
        await api('PUT', '/api/admin/main-verse', {
          mode: form.elements['mode'].value,
          reference: refInput.value,
          text: textInput.value
        });
        showMessage('Saved. The home page now shows the new main verse.', 'success');
        await loadMainVerse();
      } catch (err) {
        showMessage(err.message, 'error');
      } finally {
        save.disabled = false;
      }
    });
  }

  async function loadMainVerse() {
    const form = $('mv-form');
    if (!form) return;
    try {
      const data = await api('GET', '/api/admin/main-verse');
      form.elements['mode'].value = data.mode;
      form.elements['reference'].value = data.reference;
      form.elements['text'].value = data.text;
      $('mv-manual').hidden = data.mode === 'auto';
      $('mv-auto-note').hidden = data.mode !== 'auto';

      const verses = await api('GET', '/api/admin/verses');
      verseList = verses.items.filter((verse) => verse.published);
      const pick = $('mv-pick');
      pick.textContent = '';
      const none = el('option', null, '- choose a verse -');
      none.value = '';
      pick.appendChild(none);
      verseList.forEach((verse) => {
        const option = el('option', null, verse.reference);
        option.value = String(verse.id);
        pick.appendChild(option);
      });

      const live = await api('GET', '/api/public/main-verse');
      $('mv-preview-text').textContent = '\u201C' + live.text + '\u201D';
      $('mv-preview-ref').textContent = live.reference + (live.mode === 'auto' ? ' (Auto: changes every day)' : '');
    } catch (err) {
      showMessage(err.message, 'error');
    }
  }

  // ---------- Tab events ----------
  document.addEventListener('panel:tab', (event) => {
    if (!me) return;
    const name = event.detail && event.detail.name;
    if (name === 'notifications') loadNotifications();
    else if (name === 'requests') loadRequests();
    else if (name === 'mainverse') loadMainVerse();
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'open-tab') openTab(event.data.tab);
    });
  }

  // ---------- Start ----------
  async function init() {
    try {
      me = await api('GET', '/api/admin/me');
    } catch (err) {
      return;
    }
    csrfToken = me.csrfToken;

    const mainVerseButton = document.querySelector('.tab-button[data-tab="mainverse"]');
    if (mainVerseButton && me.canManageMainVerse) mainVerseButton.hidden = false;

    addBell();
    buildNotificationsTab();
    buildRequestsTab();
    if (me.canManageMainVerse) buildMainVerseTab();

    if (pushSupported()) {
      navigator.serviceWorker.register('/panel/sw.js', { scope: '/panel/' }).catch(() => {});
    }

    refreshCounts(false);
    setInterval(() => refreshCounts(true), 30000);

    // Coming from a phone notification: open the right tab.
    setTimeout(() => {
      const tab = String(window.location.hash || '').replace('#', '');
      if (['notifications', 'requests', 'mainverse', 'comments', 'prayer'].indexOf(tab) !== -1) openTab(tab);
    }, 600);
  }

  init();
})();