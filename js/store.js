/*
 * Store — слой данных приложения.
 * Все данные хранятся в localStorage браузера (без сервера).
 * Здесь описано, какие данные есть у приложения и как их менять.
 */
var Store = (function () {
  var KEY = 'nevyezd_state_v1';
  var state = null;

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function deepCopy(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /* Демонстрационные данные, чтобы приложение не открывалось пустым. */
  function seed() {
    return {
      event: {
        title: 'Осенний выезд 2026',
        place: 'База отдыха «Лесная поляна»',
        startDate: '2026-11-13',
        endDate: '2026-11-15',
        capacity: 40,
        contribution: 4500
      },
      currentUserId: null,
      users: [
        { id: 'u_org', name: 'Костя Орлов', role: 'organizer' },
        { id: 'u_anya', name: 'Аня Смирнова', role: 'participant' },
        { id: 'u_misha', name: 'Миша Петров', role: 'participant' }
      ],
      participants: [
        { id: 'p1', userId: 'u_anya', name: 'Аня Смирнова', group: 'ПИ-21', phone: '+7 900 111-22-33', email: 'anya@example.com', telegram: '@anya', status: 'paid', diet: 'Вегетарианка', notes: '', createdAt: '2026-09-20T10:00:00.000Z' },
        { id: 'p2', userId: 'u_misha', name: 'Миша Петров', group: 'ПИ-22', phone: '+7 900 222-33-44', email: 'misha@example.com', telegram: '@misha', status: 'pending', diet: '', notes: 'Приедет к открытию', createdAt: '2026-09-21T12:30:00.000Z' },
        { id: 'p3', userId: null, name: 'Даша Волкова', group: 'ЭК-21', phone: '+7 900 333-44-55', email: 'dasha@example.com', telegram: '@dasha', status: 'confirmed', diet: '', notes: '', createdAt: '2026-09-22T09:10:00.000Z' },
        { id: 'p4', userId: null, name: 'Илья Кузнецов', group: 'ПИ-21', phone: '+7 900 444-55-66', email: 'ilya@example.com', telegram: '@ilya', status: 'paid', diet: 'Без свинины', notes: '', createdAt: '2026-09-23T15:45:00.000Z' },
        { id: 'p5', userId: null, name: 'Соня Морозова', group: 'ЮР-22', phone: '+7 900 555-66-77', email: 'sonya@example.com', telegram: '@sonya', status: 'confirmed', diet: '', notes: '', createdAt: '2026-09-24T18:20:00.000Z' },
        { id: 'p6', userId: null, name: 'Артём Лебедев', group: 'ФИ-21', phone: '+7 900 666-77-88', email: 'artem@example.com', telegram: '@artem', status: 'pending', diet: '', notes: '', createdAt: '2026-09-25T11:05:00.000Z' }
      ],
      program: [
        { id: 'pr1', day: '2026-11-13', start: '15:00', end: '17:00', title: 'Заезд и расселение', place: 'Корпус А', responsible: 'Костя', description: 'Встречаемся у главного корпуса, разбираем вещи по комнатам.' },
        { id: 'pr2', day: '2026-11-13', start: '18:00', end: '19:00', title: 'Открытие выезда', place: 'Актовый зал', responsible: 'Костя', description: 'Знакомство, правила выезда, деление на команды.' },
        { id: 'pr3', day: '2026-11-13', start: '19:30', end: '20:30', title: 'Ужин', place: 'Столовая', responsible: 'Соня', description: '' },
        { id: 'pr4', day: '2026-11-13', start: '21:00', end: '23:00', title: 'Вечернее мероприятие', place: 'Актовый зал', responsible: 'Даша', description: 'Творческий вечер: команды готовят номера.' },
        { id: 'pr5', day: '2026-11-14', start: '08:30', end: '09:00', title: 'Зарядка', place: 'Площадка у леса', responsible: 'Илья', description: '' },
        { id: 'pr6', day: '2026-11-14', start: '09:30', end: '10:30', title: 'Завтрак', place: 'Столовая', responsible: 'Соня', description: '' },
        { id: 'pr7', day: '2026-11-14', start: '11:00', end: '13:00', title: 'Образовательный блок', place: 'Аудитория 2', responsible: 'Костя', description: 'Воркшоп по командообразованию.' },
        { id: 'pr8', day: '2026-11-14', start: '14:00', end: '18:00', title: 'Командная игра', place: 'Территория базы', responsible: 'Даша', description: 'Квест по станциям.' },
        { id: 'pr9', day: '2026-11-14', start: '21:00', end: '00:00', title: 'Дискотека', place: 'Актовый зал', responsible: 'Миша', description: '' },
        { id: 'pr10', day: '2026-11-15', start: '10:00', end: '11:30', title: 'Рефлексия и закрытие', place: 'Актовый зал', responsible: 'Костя', description: 'Подводим итоги, собираем обратную связь.' },
        { id: 'pr11', day: '2026-11-15', start: '12:00', end: '13:00', title: 'Обед и отъезд', place: 'Столовая', responsible: 'Соня', description: '' }
      ],
      announcements: [
        { id: 'a1', title: 'Возьмите тёплую одежду', body: 'На территории базы прохладно вечером. Тёплый свитер и куртка не помешают.', author: 'Костя Орлов', pinned: true, createdAt: '2026-09-26T08:00:00.000Z' },
        { id: 'a2', title: 'Взнос до 1 ноября', body: 'Организационный взнос — 4500 ₽. Успейте оплатить до 1 ноября, чтобы мы точно забронировали места.', author: 'Костя Орлов', pinned: false, createdAt: '2026-09-27T14:20:00.000Z' },
        { id: 'a3', title: 'Расписание автобусов', body: 'Общий автобус отходит от главного корпуса 13 ноября в 14:00. Кто добирается сам — напишите в беседу.', author: 'Даша Волкова', pinned: false, createdAt: '2026-09-28T17:40:00.000Z' }
      ]
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) state = JSON.parse(raw);
    } catch (e) {
      state = null;
    }
    if (!state || !state.users || !state.participants || !state.program || !state.announcements || !state.event) {
      state = seed();
      save();
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      /* localStorage может быть недоступен — молча продолжаем работать в памяти */
    }
  }

  function reset() {
    state = seed();
    save();
  }

  /* ---- Пользователь и роли ---- */
  function currentUser() {
    for (var i = 0; i < state.users.length; i++) {
      if (state.users[i].id === state.currentUserId) return state.users[i];
    }
    return null;
  }

  function isOrganizer() {
    var u = currentUser();
    return !!u && u.role === 'organizer';
  }

  function login(id) {
    state.currentUserId = id;
    save();
  }

  function logout() {
    state.currentUserId = null;
    save();
  }

  /* ---- Участники ---- */
  function participants() {
    return state.participants.slice().sort(function (a, b) {
      return a.name.localeCompare(b.name, 'ru');
    });
  }

  function myParticipant() {
    var u = currentUser();
    if (!u) return null;
    for (var i = 0; i < state.participants.length; i++) {
      if (state.participants[i].userId === u.id) return state.participants[i];
    }
    return null;
  }

  function addParticipant(data) {
    var p = {
      id: uid('p'),
      userId: data.userId || null,
      name: data.name || '',
      group: data.group || '',
      phone: data.phone || '',
      email: data.email || '',
      telegram: data.telegram || '',
      status: data.status || 'pending',
      diet: data.diet || '',
      notes: data.notes || '',
      createdAt: nowIso()
    };
    state.participants.push(p);
    save();
    return p;
  }

  function updateParticipant(id, data) {
    var p = null;
    for (var i = 0; i < state.participants.length; i++) {
      if (state.participants[i].id === id) p = state.participants[i];
    }
    if (!p) return null;
    for (var k in data) {
      if (Object.prototype.hasOwnProperty.call(data, k)) p[k] = data[k];
    }
    if (data.name && p.userId) {
      for (var j = 0; j < state.users.length; j++) {
        if (state.users[j].id === p.userId) state.users[j].name = data.name;
      }
    }
    save();
    return p;
  }

  function deleteParticipant(id) {
    state.participants = state.participants.filter(function (p) {
      return p.id !== id;
    });
    save();
  }

  /* Самостоятельная регистрация участника: создаёт аккаунт + заявку и сразу входит. */
  function register(data) {
    var user = { id: uid('u'), name: data.name || 'Участник', role: 'participant' };
    state.users.push(user);
    data.userId = user.id;
    addParticipant(data);
    state.currentUserId = user.id;
    save();
    return user;
  }

  function users() {
    return state.users.slice();
  }

  /* ---- Программа ---- */
  function program() {
    return state.program.slice().sort(function (a, b) {
      return (a.day + a.start).localeCompare(b.day + b.start);
    });
  }

  function addProgram(data) {
    var item = {
      id: uid('pr'),
      day: data.day || '',
      start: data.start || '',
      end: data.end || '',
      title: data.title || '',
      place: data.place || '',
      responsible: data.responsible || '',
      description: data.description || ''
    };
    state.program.push(item);
    save();
    return item;
  }

  function updateProgram(id, data) {
    for (var i = 0; i < state.program.length; i++) {
      if (state.program[i].id === id) {
        for (var k in data) {
          if (Object.prototype.hasOwnProperty.call(data, k)) state.program[i][k] = data[k];
        }
        save();
        return state.program[i];
      }
    }
    return null;
  }

  function deleteProgram(id) {
    state.program = state.program.filter(function (p) {
      return p.id !== id;
    });
    save();
  }

  /* ---- Объявления ---- */
  function announcements() {
    return state.announcements.slice().sort(function (a, b) {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
  }

  function addAnnouncement(data) {
    var u = currentUser();
    var a = {
      id: uid('a'),
      title: data.title || '',
      body: data.body || '',
      author: u ? u.name : '—',
      pinned: !!data.pinned,
      createdAt: nowIso()
    };
    state.announcements.unshift(a);
    save();
    return a;
  }

  function updateAnnouncement(id, data) {
    for (var i = 0; i < state.announcements.length; i++) {
      if (state.announcements[i].id === id) {
        state.announcements[i].title = data.title || '';
        state.announcements[i].body = data.body || '';
        state.announcements[i].pinned = !!data.pinned;
        save();
        return state.announcements[i];
      }
    }
    return null;
  }

  function deleteAnnouncement(id) {
    state.announcements = state.announcements.filter(function (a) {
      return a.id !== id;
    });
    save();
  }

  function togglePin(id) {
    for (var i = 0; i < state.announcements.length; i++) {
      if (state.announcements[i].id === id) {
        state.announcements[i].pinned = !state.announcements[i].pinned;
        save();
        return state.announcements[i];
      }
    }
    return null;
  }

  function event() {
    return deepCopy(state.event);
  }

  return {
    load: load,
    save: save,
    reset: reset,
    event: event,
    users: users,
    currentUser: currentUser,
    isOrganizer: isOrganizer,
    login: login,
    logout: logout,
    participants: participants,
    myParticipant: myParticipant,
    addParticipant: addParticipant,
    updateParticipant: updateParticipant,
    deleteParticipant: deleteParticipant,
    register: register,
    program: program,
    addProgram: addProgram,
    updateProgram: updateProgram,
    deleteProgram: deleteProgram,
    announcements: announcements,
    addAnnouncement: addAnnouncement,
    updateAnnouncement: updateAnnouncement,
    deleteAnnouncement: deleteAnnouncement,
    togglePin: togglePin
  };
})();
