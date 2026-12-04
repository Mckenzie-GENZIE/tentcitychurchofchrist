(function () {
  'use strict';

  var form = document.getElementById('login-form');
  var errorBox = document.getElementById('signin-error');
  var button = document.getElementById('login-button');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  // If you are already signed in, go straight to the dashboard.
  fetch('/api/admin/me', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    .then(function (response) {
      if (response.ok) window.location.href = '/panel/dashboard';
    })
    .catch(function () { /* the server may be off; the form will explain later */ });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    errorBox.hidden = true;

    var username = document.getElementById('username').value.trim();
    var password = document.getElementById('password').value;
    if (!username || !password) {
      showError('Please type your username and your password.');
      return;
    }

    button.disabled = true;
    button.textContent = 'Signing in...';

    fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ username: username, password: password })
    })
      .then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          if (response.ok) {
            window.location.href = '/panel/dashboard';
            return;
          }
          showError(data.error || 'Sign in failed (error ' + response.status + ').');
          document.getElementById('password').value = '';
          button.disabled = false;
          button.textContent = 'Sign in';
        });
      })
      .catch(function () {
        showError('Could not reach the server. Make sure it is running (npm start) and try again.');
        button.disabled = false;
        button.textContent = 'Sign in';
      });
  });
})();