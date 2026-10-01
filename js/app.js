/*
 * app.js — весь интерфейс приложения: экраны, навигация, формы.
 * Принцип простой: есть состояние (Store), функция render() рисует HTML,
 * а клики обрабатываются через data-action.
 */
(function () {
  var app = document.getElementById('app');
  var participantQuery = '';

  /* ---------- Вспомогательные функции ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).slice(0, 2);
    return parts.map(function (p) { return p.charAt(0).toUpperCase(); }).join('') || '?';
  }

  function fmtDay(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T00:00:00');
    var s = d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function fmtDateTime(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    } catch (e) { return ''; }
  }

  var STATUS = {
    pending: { label: 'Заявка', cls: 'badge-warn' },
    confirmed: { label: 'Подтверждён', cls: 'badge-info' },
    paid: { label: 'Оплачено', cls: 'badge-ok' }
  };

  function statusMeta(s) {
    return STATUS[s] || { label: s, cls: '' };
  }

  function daysUntil(iso) {
    if (!iso) return null;
    var target = new Date(iso + 'T00:00:00');
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((target - today) / 86400000);
  }

  function icon(name) {
    var paths = {
      grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
      users: '<circle cx="9" cy="8" r="3.5"/><path d="M3.5 20c0-3.1 2.5-5.5 5.5-5.5s5.5 2.4 5.5 5.5"/><path d="M16 5.5a3.3 3.3 0 0 1 0 6.6"/><path d="M17.5 14.2c2.1.6 3.5 2.5 3.5 4.8"/>',
      calendar: '<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18"/><path d="M8 3v3M16 3v3"/>',
      megaphone: '<path d="M4 10.5v3a1 1 0 0 0 1 1h2l5 3.5V6L7 9.5H5a1 1 0 0 0-1 1z"/><path d="M16.5 8.5a4.5 4.5 0 0 1 0 7"/>',
      edit: '<path d="M4 20h4l10-10-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
      trash: '<path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M6 7l1 13h10l1-13"/>',
      pin: '<path d="M12 3l2.3 4.7 5.2.8-3.8 3.6.9 5.1L12 14.9 7.4 17.2l.9-5.1L4.5 8.5l5.2-.8z"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      logout: '<path d="M15 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h9"/><path d="M18 12H9"/><path d="M15 9l3 3-3 3"/>',
      search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-3.5-3.5"/>',
      check: '<path d="M5 13l4 4L19 7"/>'
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || '') + '</svg>';
  }

  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('show'); });
    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.remove(); }, 250);
    }, 2200);
  }

  /* ---------- Модальное окно с формой ---------- */
  function openModal(opts) {
    closeModal();
    var wrap = document.createElement('div');
    wrap.className = 'modal-overlay';
    wrap.id = 'modal';
    wrap.innerHTML =
      '<div class="modal">' +
        '<form id="modal-form">' +
          '<div class="modal-head"><h3>' + esc(opts.title) + '</h3>' +
            '<button type="button" class="icon-btn" data-action="close-modal" aria-label="Закрыть">&times;</button>' +
          '</div>' +
          '<div class="modal-body">' + opts.body + '</div>' +
          '<div class="modal-foot">' +
            '<button type="button" class="btn btn-ghost" data-action="close-modal">Отмена</button>' +
            '<button type="submit" class="btn btn-primary">' + esc(opts.submitLabel || 'Сохранить') + '</button>' +
          '</div>' +
        '</form>' +
      '</div>';
    document.body.appendChild(wrap);

    document.getElementById('modal-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var data = {};
      new FormData(e.target).forEach(function (v, k) { data[k] = typeof v === 'string' ? v.trim() : v; });
      opts.onSubmit(data);
    });

    var first = wrap.querySelector('input, select, textarea');
    if (first) first.focus();
  }

  function closeModal() {
    var m = document.getElementById('modal');
    if (m) m.remove();
  }

  /* ---------- Экран входа ---------- */
  function renderAuth() {
    var ev = Store.event();
    var accounts = Store.users().map(function (u) {
      var role = u.role === 'organizer' ? 'Организатор' : 'Участник';
      return '<button class="account" data-action="login" data-id="' + u.id + '">' +
        '<span class="avatar av-' + u.role + '">' + esc(initials(u.name)) + '</span>' +
        '<span class="account-main">' +
          '<span class="account-name">' + esc(u.name) + '</span>' +
          '<span class="account-role">' + role + '</span>' +
        '</span>' +
        '<span class="account-go">Войти</span>' +
      '</button>';
    }).join('');

    app.innerHTML =
      '<div class="auth">' +
        '<div class="auth-card">' +
          '<div class="brand brand-center">' + icon('calendar') + '<span>Выезд</span></div>' +
          '<h1>' + esc(ev.title) + '</h1>' +
          '<p class="muted">' + esc(ev.place) + ' · ' + esc(fmtDay(ev.startDate)) + ' — ' + esc(fmtDay(ev.endDate)) + '</p>' +
          '<div class="demo-label">Быстрый вход (демо)</div>' +
          '<div class="account-list">' + accounts + '</div>' +
          '<button class="btn btn-primary btn-block" data-action="open-register">Зарегистрироваться как участник</button>' +
          '<button class="link-muted" data-action="reset">Сбросить демо-данные</button>' +
        '</div>' +
      '</div>';
  }

  /* ---------- Каркас приложения ---------- */
  var NAV = [
    { route: 'overview', label: 'Обзор', ic: 'grid' },
    { route: 'participants', label: 'Участники', labelParticipant: 'Моя заявка', ic: 'users' },
    { route: 'program', label: 'Программа', ic: 'calendar' },
    { route: 'announcements', label: 'Объявления', ic: 'megaphone' }
  ];

  function currentRoute() {
    var h = location.hash.replace(/^#\/?/, '');
    for (var i = 0; i < NAV.length; i++) if (NAV[i].route === h) return h;
    return 'overview';
  }

  var TITLES = {
    overview: { t: 'Обзор', s: 'Главное о выезде' },
    participants: { t: 'Участники', s: 'Заявки и статусы' },
    program: { t: 'Программа', s: 'Расписание по дням' },
    announcements: { t: 'Объявления', s: 'Важные новости' }
  };

  function renderShell() {
    var route = currentRoute();
    var user = Store.currentUser();
    var isOrg = Store.isOrganizer();
    var ev = Store.event();

    var nav = NAV.map(function (n) {
      var label = (!isOrg && n.labelParticipant) ? n.labelParticipant : n.label;
      return '<button class="nav-item' + (n.route === route ? ' active' : '') + '" data-action="nav" data-route="' + n.route + '">' +
        icon(n.ic) + '<span>' + label + '</span></button>';
    }).join('');

    var meta = TITLES[route];
    var title = meta.t;
    if (!isOrg && route === 'participants') title = 'Моя заявка';
    if (!isOrg && route === 'announcements') title = 'Объявления';

    app.innerHTML =
      '<div class="app-shell">' +
        '<aside class="sidebar">' +
          '<div class="brand">' + icon('calendar') + '<span>Выезд</span></div>' +
          '<nav class="nav">' + nav + '</nav>' +
          '<div class="user-box">' +
            '<span class="avatar av-' + user.role + '">' + esc(initials(user.name)) + '</span>' +
            '<span class="user-info"><span class="user-name">' + esc(user.name) + '</span>' +
            '<span class="user-role">' + (isOrg ? 'Организатор' : 'Участник') + '</span></span>' +
            '<button class="icon-btn" data-action="logout" title="Выйти">' + icon('logout') + '</button>' +
          '</div>' +
        '</aside>' +
        '<main class="main">' +
          '<header class="topbar">' +
            '<div><h2>' + esc(title) + '</h2><div class="muted small">' + esc(meta.s) + '</div></div>' +
            '<div class="event-chip">' + esc(ev.title) + ' · ' + daysLabel(ev.startDate) + '</div>' +
          '</header>' +
          '<div class="view" id="view"></div>' +
        '</main>' +
      '</div>';

    renderView(route);
  }

  function daysLabel(iso) {
    var d = daysUntil(iso);
    if (d == null) return '';
    if (d > 0) return 'через ' + d + ' ' + plural(d, 'день', 'дня', 'дней');
    if (d === 0) return 'сегодня';
    return 'прошло';
  }

  function plural(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
    return many;
  }

  function renderView(route) {
    var view = document.getElementById('view');
    if (route === 'participants') view.innerHTML = renderParticipants();
    else if (route === 'program') view.innerHTML = renderProgram();
    else if (route === 'announcements') view.innerHTML = renderAnnouncements();
    else view.innerHTML = renderOverview();
  }

  /* ---------- Раздел: Обзор ---------- */
  function renderOverview() {
    var isOrg = Store.isOrganizer();
    var parts = Store.participants();
    var total = parts.length;
    var confirmed = parts.filter(function (p) { return p.status === 'confirmed' || p.status === 'paid'; }).length;
    var paid = parts.filter(function (p) { return p.status === 'paid'; }).length;
    var pending = parts.filter(function (p) { return p.status === 'pending'; }).length;
    var ev = Store.event();
    var capacity = ev.capacity || 0;
    var fillPct = capacity ? Math.min(100, Math.round((confirmed / capacity) * 100)) : 0;
    var payPct = total ? Math.round((paid / total) * 100) : 0;

    var myPart = Store.myParticipant();

    var stat = function (value, label, cls) {
      return '<div class="stat ' + (cls || '') + '"><div class="stat-value">' + value + '</div><div class="stat-label">' + label + '</div></div>';
    };

    var next = Store.program().filter(function (it) {
      return new Date(it.day + 'T' + (it.start || '00:00') + ':00') >= new Date();
    }).slice(0, 4);

    var nextHtml = next.length
      ? next.map(function (it) {
          return '<div class="timeline-item">' +
            '<div class="time-col"><span class="time">' + esc(it.start) + '</span><span class="muted small">' + esc(fmtDateTime(it.day)) + '</span></div>' +
            '<div class="timeline-main"><div class="row-name">' + esc(it.title) + '</div>' +
            '<div class="muted small">' + esc(it.place || '') + (it.responsible ? ' · ' + esc(it.responsible) : '') + '</div></div>' +
          '</div>';
        }).join('')
      : '<p class="muted">Программа пока не заполнена.</p>';

    var pinned = Store.announcements().filter(function (a) { return a.pinned; }).slice(0, 3);
    var pinnedHtml = pinned.length
      ? pinned.map(function (a) {
          return '<div class="pin-item"><div class="pin-dot">' + icon('pin') + '</div>' +
            '<div><div class="row-name">' + esc(a.title) + '</div><div class="muted small">' + esc(a.body) + '</div></div></div>';
        }).join('')
      : '<p class="muted">Закреплённых объявлений нет.</p>';

    var organizerActions = isOrg
      ? '<div class="hero-actions">' +
          '<button class="btn btn-light" data-action="participant-new">' + icon('plus') + 'Участник</button>' +
          '<button class="btn btn-light" data-action="program-new">' + icon('plus') + 'Блок программы</button>' +
          '<button class="btn btn-light" data-action="announcement-new">' + icon('plus') + 'Объявление</button>' +
        '</div>'
      : '';

    var participantCard = (!isOrg && myPart)
      ? '<div class="card"><div class="card-head"><h3>Мой статус</h3></div>' + myStatusBlock(myPart) + '</div>'
      : '';

    return '' +
      '<div class="hero">' +
        '<div class="hero-main">' +
          '<div class="hero-kicker">' + esc(fmtDay(ev.startDate)) + ' — ' + esc(fmtDay(ev.endDate)) + '</div>' +
          '<h1>' + esc(ev.title) + '</h1>' +
          '<p class="muted">' + esc(ev.place) + ' · организационный взнос ' + esc(ev.contribution) + ' &#8381;</p>' +
          '<div class="hero-countdown">' + daysLabel(ev.startDate) + '</div>' +
          organizerActions +
        '</div>' +
      '</div>' +

      '<div class="stats">' +
        stat(total, 'Всего заявок') +
        stat(confirmed, 'Подтверждено', 'ok') +
        stat(paid, 'Оплачено', 'info') +
        stat(pending, 'Ждут подтверждения', 'warn') +
      '</div>' +

      '<div class="grid-2">' +
        '<div class="card">' +
          '<div class="card-head"><h3>Заполненность</h3><span class="muted small">' + confirmed + ' из ' + capacity + '</span></div>' +
          '<div class="progress"><div class="progress-bar" style="width:' + fillPct + '%"></div></div>' +
          '<div class="muted small mt">Оплатили взнос: ' + paid + ' из ' + total + ' (' + payPct + '%)</div>' +
          '<div class="progress mt"><div class="progress-bar alt" style="width:' + payPct + '%"></div></div>' +
        '</div>' +
        participantCard +
        '<div class="card">' +
          '<div class="card-head"><h3>Скоро по программе</h3>' +
            '<button class="link-inline" data-action="nav" data-route="program">Вся программа</button></div>' +
          nextHtml +
        '</div>' +
        '<div class="card">' +
          '<div class="card-head"><h3>Закреплённое</h3>' +
            '<button class="link-inline" data-action="nav" data-route="announcements">Все объявления</button></div>' +
          pinnedHtml +
        '</div>' +
      '</div>';
  }

  function myStatusBlock(p) {
    var m = statusMeta(p.status);
    var hint = {
      pending: 'Заявка отправлена. Организатор проверит её и подтвердит участие.',
      confirmed: 'Вы в списке! Осталось оплатить взнос.',
      paid: 'Оплата получена. До встречи на выезде!'
    }[p.status] || '';
    return '<div class="my-status">' +
      '<span class="badge ' + m.cls + ' big">' + esc(m.label) + '</span>' +
      '<p class="muted">' + esc(hint) + '</p>' +
      '<button class="btn btn-ghost" data-action="participant-edit-self">Изменить данные</button>' +
      '</div>';
  }

  /* ---------- Раздел: Участники ---------- */
  function renderParticipants() {
    if (!Store.isOrganizer()) return renderMyRegistration();

    return '<div class="toolbar">' +
        '<div class="search"><span class="search-ic">' + icon('search') + '</span>' +
          '<input id="p-search" type="text" placeholder="Поиск по имени или группе" value="' + esc(participantQuery) + '"></div>' +
        '<button class="btn btn-primary" data-action="participant-new">' + icon('plus') + 'Добавить участника</button>' +
      '</div>' +
      '<div id="participants-list">' + renderParticipantsList() + '</div>';
  }

  function renderParticipantsList() {
    var q = participantQuery.trim().toLowerCase();
    var items = Store.participants().filter(function (p) {
      if (!q) return true;
      return (p.name + ' ' + p.group).toLowerCase().indexOf(q) >= 0;
    });

    if (!items.length) {
      return '<div class="empty">' + icon('users') + '<p>' + (q ? 'Никого не нашли.' : 'Пока нет ни одной заявки.') + '</p></div>';
    }

    return '<div class="list">' + items.map(function (p) {
      var m = statusMeta(p.status);
      var contacts = [p.group, p.telegram, p.phone].filter(Boolean).map(esc).join(' · ');
      var options = Object.keys(STATUS).map(function (k) {
        return '<option value="' + k + '"' + (p.status === k ? ' selected' : '') + '>' + STATUS[k].label + '</option>';
      }).join('');
      return '<div class="row">' +
        '<span class="avatar av-participant">' + esc(initials(p.name)) + '</span>' +
        '<div class="row-main">' +
          '<div class="row-name">' + esc(p.name) + ' <span class="badge ' + m.cls + '">' + esc(m.label) + '</span></div>' +
          '<div class="row-sub">' + (contacts || 'Без контактов') + (p.diet ? ' · ' + esc(p.diet) : '') + '</div>' +
        '</div>' +
        '<div class="row-actions">' +
          '<select class="status-select" data-action="set-status" data-id="' + p.id + '">' + options + '</select>' +
          '<button class="icon-btn" data-action="participant-edit" data-id="' + p.id + '" title="Изменить">' + icon('edit') + '</button>' +
          '<button class="icon-btn danger" data-action="participant-delete" data-id="' + p.id + '" title="Удалить">' + icon('trash') + '</button>' +
        '</div>' +
      '</div>';
    }).join('') + '</div>';
  }

  function renderMyRegistration() {
    var p = Store.myParticipant();
    if (!p) {
      return '<div class="empty">' + icon('users') + '<p>У вас пока нет заявки на выезд.</p>' +
        '<button class="btn btn-primary" data-action="open-register">Заполнить заявку</button></div>';
    }
    var m = statusMeta(p.status);
    var field = function (label, value) {
      return '<div class="field-view"><div class="field-label">' + esc(label) + '</div><div class="field-value">' + (value ? esc(value) : '<span class="muted">—</span>') + '</div></div>';
    };
    return '<div class="card my-card">' +
      '<div class="my-card-head">' +
        '<span class="avatar av-participant big">' + esc(initials(p.name)) + '</span>' +
        '<div><div class="my-name">' + esc(p.name) + '</div>' +
          '<span class="badge ' + m.cls + ' big">' + esc(m.label) + '</span></div>' +
        '<button class="btn btn-ghost" data-action="participant-edit-self">Изменить</button>' +
      '</div>' +
      '<div class="fields">' +
        field('Группа', p.group) + field('Телефон', p.phone) +
        field('Email', p.email) + field('Telegram', p.telegram) +
        field('Питание / особенности', p.diet) + field('Комментарий', p.notes) +
      '</div>' +
    '</div>';
  }

  /* ---------- Раздел: Программа ---------- */
  function renderProgram() {
    var isOrg = Store.isOrganizer();
    var items = Store.program();

    var head = '<div class="toolbar">' +
      '<div class="muted small">' + items.length + ' ' + plural(items.length, 'блок', 'блока', 'блоков') + ' в программе</div>' +
      (isOrg ? '<button class="btn btn-primary" data-action="program-new">' + icon('plus') + 'Добавить блок</button>' : '') +
    '</div>';

    if (!items.length) {
      return head + '<div class="empty">' + icon('calendar') + '<p>Программа пока пустая.</p></div>';
    }

    var days = {};
    items.forEach(function (it) { (days[it.day] = days[it.day] || []).push(it); });

    var html = Object.keys(days).sort().map(function (day) {
      var list = days[day].map(function (it) {
        return '<div class="timeline-item">' +
          '<div class="time-col"><span class="time">' + esc(it.start || '--:--') + (it.end ? '–' + esc(it.end) : '') + '</span></div>' +
          '<div class="timeline-main">' +
            '<div class="row-name">' + esc(it.title) + '</div>' +
            (it.place || it.responsible ? '<div class="muted small">' + [it.place, it.responsible].filter(Boolean).map(esc).join(' · ') + '</div>' : '') +
            (it.description ? '<div class="timeline-desc">' + esc(it.description) + '</div>' : '') +
          '</div>' +
          (isOrg ? '<div class="row-actions">' +
            '<button class="icon-btn" data-action="program-edit" data-id="' + it.id + '" title="Изменить">' + icon('edit') + '</button>' +
            '<button class="icon-btn danger" data-action="program-delete" data-id="' + it.id + '" title="Удалить">' + icon('trash') + '</button>' +
          '</div>' : '') +
        '</div>';
      }).join('');
      return '<div class="card"><div class="card-head"><h3>' + esc(fmtDay(day)) + '</h3></div>' + list + '</div>';
    }).join('');

    return head + html;
  }

  /* ---------- Раздел: Объявления ---------- */
  function renderAnnouncements() {
    var isOrg = Store.isOrganizer();
    var items = Store.announcements();

    var head = '<div class="toolbar">' +
      '<div class="muted small">' + items.length + ' ' + plural(items.length, 'объявление', 'объявления', 'объявлений') + '</div>' +
      (isOrg ? '<button class="btn btn-primary" data-action="announcement-new">' + icon('plus') + 'Новое объявление</button>' : '') +
    '</div>';

    if (!items.length) {
      return head + '<div class="empty">' + icon('megaphone') + '<p>Объявлений пока нет.</p></div>';
    }

    var list = items.map(function (a) {
      return '<div class="card announcement' + (a.pinned ? ' pinned' : '') + '">' +
        '<div class="announcement-head">' +
          '<div><div class="row-name">' + esc(a.title) + (a.pinned ? ' <span class="badge badge-pin">Закреплено</span>' : '') + '</div>' +
            '<div class="muted small">' + esc(a.author) + ' · ' + esc(fmtDateTime(a.createdAt)) + '</div></div>' +
          (isOrg ? '<div class="row-actions">' +
            '<button class="icon-btn" data-action="announcement-pin" data-id="' + a.id + '" title="Закрепить">' + icon('pin') + '</button>' +
            '<button class="icon-btn" data-action="announcement-edit" data-id="' + a.id + '" title="Изменить">' + icon('edit') + '</button>' +
            '<button class="icon-btn danger" data-action="announcement-delete" data-id="' + a.id + '" title="Удалить">' + icon('trash') + '</button>' +
          '</div>' : '') +
        '</div>' +
        '<p class="announcement-body">' + esc(a.body) + '</p>' +
      '</div>';
    }).join('');

    return head + list;
  }

  /* ---------- Формы ---------- */
  function registerForm() {
    openModal({
      title: 'Заявка на выезд',
      submitLabel: 'Отправить заявку',
      body:
        '<div class="field"><label>Имя и фамилия *</label><input name="name" required placeholder="Иван Иванов"></div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Группа</label><input name="group" placeholder="ПИ-21"></div>' +
          '<div class="field"><label>Телефон</label><input name="phone" placeholder="+7 900 000-00-00"></div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Email</label><input name="email" type="email" placeholder="you@example.com"></div>' +
          '<div class="field"><label>Telegram</label><input name="telegram" placeholder="@nickname"></div>' +
        '</div>' +
        '<div class="field"><label>Питание / особенности</label><input name="diet" placeholder="Например, вегетарианство"></div>' +
        '<div class="field"><label>Комментарий</label><textarea name="notes" rows="2" placeholder="Пожелания, вопросы"></textarea></div>',
      onSubmit: function (data) {
        if (!data.name) return;
        Store.register(data);
        closeModal();
        toast('Заявка отправлена');
        render();
      }
    });
  }

  function participantForm(existing) {
    var isOrg = Store.isOrganizer();
    var p = existing || { status: 'pending' };
    var statusOptions = Object.keys(STATUS).map(function (k) {
      return '<option value="' + k + '"' + (p.status === k ? ' selected' : '') + '>' + STATUS[k].label + '</option>';
    }).join('');

    var groupAndStatus = isOrg
      ? '<div class="grid-2">' +
          '<div class="field"><label>Группа</label><input name="group" value="' + esc(p.group || '') + '" placeholder="ПИ-21"></div>' +
          '<div class="field"><label>Статус</label><select name="status">' + statusOptions + '</select></div>' +
        '</div>'
      : '<div class="field"><label>Группа</label><input name="group" value="' + esc(p.group || '') + '" placeholder="ПИ-21"></div>';

    openModal({
      title: existing ? 'Изменить участника' : 'Новый участник',
      submitLabel: existing ? 'Сохранить' : 'Добавить',
      body:
        '<div class="field"><label>Имя и фамилия *</label><input name="name" required value="' + esc(p.name || '') + '"></div>' +
        groupAndStatus +
        '<div class="grid-2">' +
          '<div class="field"><label>Телефон</label><input name="phone" value="' + esc(p.phone || '') + '"></div>' +
          '<div class="field"><label>Telegram</label><input name="telegram" value="' + esc(p.telegram || '') + '" placeholder="@nickname"></div>' +
        '</div>' +
        '<div class="field"><label>Email</label><input name="email" type="email" value="' + esc(p.email || '') + '"></div>' +
        '<div class="field"><label>Питание / особенности</label><input name="diet" value="' + esc(p.diet || '') + '"></div>' +
        '<div class="field"><label>Комментарий</label><textarea name="notes" rows="2">' + esc(p.notes || '') + '</textarea></div>',
      onSubmit: function (data) {
        if (!data.name) return;
        if (!isOrg && existing) data.status = existing.status;
        if (existing) {
          Store.updateParticipant(existing.id, data);
          toast('Данные обновлены');
        } else {
          Store.addParticipant(data);
          toast('Участник добавлен');
        }
        closeModal();
        render();
      }
    });
  }

  function programForm(existing) {
    var ev = Store.event();
    var p = existing || { day: ev.startDate, start: '', end: '' };
    openModal({
      title: existing ? 'Изменить блок' : 'Новый блок программы',
      submitLabel: existing ? 'Сохранить' : 'Добавить',
      body:
        '<div class="field"><label>Название *</label><input name="title" required value="' + esc(p.title || '') + '" placeholder="Например, Образовательный блок"></div>' +
        '<div class="grid-3">' +
          '<div class="field"><label>Дата</label><input name="day" type="date" value="' + esc(p.day || '') + '"></div>' +
          '<div class="field"><label>Начало</label><input name="start" type="time" value="' + esc(p.start || '') + '"></div>' +
          '<div class="field"><label>Конец</label><input name="end" type="time" value="' + esc(p.end || '') + '"></div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Место</label><input name="place" value="' + esc(p.place || '') + '" placeholder="Актовый зал"></div>' +
          '<div class="field"><label>Ответственный</label><input name="responsible" value="' + esc(p.responsible || '') + '" placeholder="Имя"></div>' +
        '</div>' +
        '<div class="field"><label>Описание</label><textarea name="description" rows="2">' + esc(p.description || '') + '</textarea></div>',
      onSubmit: function (data) {
        if (!data.title) return;
        if (existing) {
          Store.updateProgram(existing.id, data);
          toast('Блок обновлён');
        } else {
          Store.addProgram(data);
          toast('Блок добавлен');
        }
        closeModal();
        render();
      }
    });
  }

  function announcementForm(existing) {
    var a = existing || {};
    openModal({
      title: existing ? 'Изменить объявление' : 'Новое объявление',
      submitLabel: existing ? 'Сохранить' : 'Опубликовать',
      body:
        '<div class="field"><label>Заголовок *</label><input name="title" required value="' + esc(a.title || '') + '" placeholder="Важная информация"></div>' +
        '<div class="field"><label>Текст</label><textarea name="body" rows="4" placeholder="Что нужно сообщить?">' + esc(a.body || '') + '</textarea></div>' +
        '<label class="checkbox"><input type="checkbox" name="pinned"' + (a.pinned ? ' checked' : '') + '> Закрепить сверху</label>',
      onSubmit: function (data) {
        if (!data.title) return;
        data.pinned = !!data.pinned;
        if (existing) {
          Store.updateAnnouncement(existing.id, data);
          toast('Объявление обновлено');
        } else {
          Store.addAnnouncement(data);
          toast('Объявление опубликовано');
        }
        closeModal();
        render();
      }
    });
  }

  function findParticipant(id) {
    var list = Store.participants();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function findProgram(id) {
    var list = Store.program();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function findAnnouncement(id) {
    var list = Store.announcements();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* ---------- Обработчики событий ---------- */
  function onAction(action, el) {
    var id = el.dataset.id;

    if (action === 'login') { Store.login(id); location.hash = '#/overview'; render(); return; }
    if (action === 'logout') { Store.logout(); render(); return; }
    if (action === 'nav') { location.hash = '#/' + el.dataset.route; return; }
    if (action === 'close-modal') { closeModal(); return; }

    if (action === 'open-register') { registerForm(); return; }
    if (action === 'reset') {
      if (confirm('Сбросить все данные и вернуть демо-пример?')) { Store.reset(); render(); }
      return;
    }

    if (action === 'participant-new') { participantForm(null); return; }
    if (action === 'participant-edit') { participantForm(findParticipant(id)); return; }
    if (action === 'participant-edit-self') { participantForm(Store.myParticipant()); return; }
    if (action === 'participant-delete') {
      var p = findParticipant(id);
      if (p && confirm('Удалить участника «' + p.name + '»?')) { Store.deleteParticipant(id); toast('Участник удалён'); render(); }
      return;
    }

    if (action === 'program-new') { programForm(null); return; }
    if (action === 'program-edit') { programForm(findProgram(id)); return; }
    if (action === 'program-delete') {
      if (confirm('Удалить этот блок программы?')) { Store.deleteProgram(id); toast('Блок удалён'); render(); }
      return;
    }

    if (action === 'announcement-new') { announcementForm(null); return; }
    if (action === 'announcement-edit') { announcementForm(findAnnouncement(id)); return; }
    if (action === 'announcement-pin') { Store.togglePin(id); render(); return; }
    if (action === 'announcement-delete') {
      if (confirm('Удалить объявление?')) { Store.deleteAnnouncement(id); toast('Объявление удалено'); render(); }
      return;
    }
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var action = el.dataset.action;
    if (action === 'set-status') return; /* обрабатывается на change */
    if (el.tagName === 'SELECT') return;
    onAction(action, el);
  });

  document.addEventListener('change', function (e) {
    var el = e.target.closest('[data-action="set-status"]');
    if (!el) return;
    Store.updateParticipant(el.dataset.id, { status: el.value });
    toast('Статус обновлён');
    render();
  });

  document.addEventListener('input', function (e) {
    var el = e.target.closest('#p-search');
    if (!el) return;
    participantQuery = el.value;
    var list = document.getElementById('participants-list');
    if (list) list.innerHTML = renderParticipantsList();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeModal();
  });

  window.addEventListener('hashchange', function () {
    if (!Store.currentUser()) { renderAuth(); return; }
    renderShell();
  });

  /* ---------- Запуск ---------- */
  function render() {
    if (!Store.currentUser()) { renderAuth(); return; }
    renderShell();
  }

  Store.load();
  if (!location.hash) location.hash = '#/overview';
  render();
})();
