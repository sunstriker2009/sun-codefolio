import { cleanTag, findTaggedSnippets, tagKey } from '../shared/snippet-tags.mjs?v=validators-1';
import { patterns, platforms } from './patterns.mjs?v=tag-management-1';
import { recipeUsage } from './recipe-usage.mjs?v=regex-recipes-1';
import { createRunner } from './runner.mjs?v=xpath-1';
import { exportRegexBackup, loadPersonalData, mergeRegexBackup, readRegexBackup, savePersonalData } from './personal.mjs?v=regex-cases-1';
import { createCasePanel } from './case-panel.mjs?v=detail-tabs-2';
import { readTestCases } from './test-cases.mjs?v=regex-cases-1';

const byId = id => document.getElementById(id);
const search = byId('pattern-search');
const platform = byId('detail-platform');
const newPattern = byId('new-pattern');
const customTitle = byId('custom-title');
const customExpression = byId('custom-expression');
const editorStatus = byId('editor-status');
const savePattern = byId('save-pattern');
const previous = byId('previous-pattern');
const next = byId('next-pattern');
const results = byId('patterns');
const chips = byId('active-filters');
const favorite = byId('favorite');
const favoritesOnly = byId('favorites-only');
const tagOptions = byId('tag-options');
const tagManagementStatus = byId('tag-management-status');
const systemTags = new Set(patterns.flatMap(entry => entry.tags).map(tagKey));
const tagEditor = byId('tag-editor');
const tagName = byId('tag-name');
const detail = byId('detail');
const detailStatus = byId('detail-status');
const testingTabs = [byId('try-it-tab'), byId('test-cases-tab')];
const input = byId('test-input');
const examplePicker = byId('example-picker');
const toast = byId('regex-toast');
let toastTimer;
const testButton = byId('test-button');
const testStatus = byId('test-status');
const matchMode = byId('match-mode');
const matchOutput = byId('match-output');
const highlightedInput = byId('highlighted-input');
const matchPicker = byId('match-picker');
const matchResult = byId('match-result');
// The packaged site build enables this; the manual legacy build does not.
const defaultTryPane = false;
const defaultPythonTryPane = false;
const defaultJavaScriptTryPane = false;
const defaultPcre2TryPane = false;
const defaultGoTryPane = false;
const regexPreferences = new URLSearchParams(location.search);
const tryPanePreference = regexPreferences.get('trypane');
const pythonTryPanePreference = regexPreferences.get('trypane-python');
const javascriptTryPanePreference = regexPreferences.get('trypane-js');
const pcre2TryPanePreference = regexPreferences.get('trypane-pcre2');
const goTryPanePreference = regexPreferences.get('trypane-go');
function useTryPane(engine) {
  if (engine === 'pcre2') return defaultPcre2TryPane && pcre2TryPanePreference !== '0';
  if (engine === 'go') return defaultGoTryPane && goTryPanePreference !== '0';
  if (engine === 'javascript') return defaultJavaScriptTryPane && javascriptTryPanePreference !== '0';
  return engine === 'csharp'
    ? tryPanePreference === '1' || (defaultTryPane && tryPanePreference !== '0')
    : engine === 'python' && defaultPythonTryPane && pythonTryPanePreference !== '0';
}
let syncTryPane;
let tryPaneModule;
const tryPaneRunners = new Map();
let loadingTryPane = false;
const backupFile = byId('backup-file');
const backupStatus = byId('backup-status');
const runners = Object.fromEntries(Object.keys(platforms).map(key => [key, createRunner(key)]));
const casePanel = createCasePanel({
  expression: activeExpression,
  engine: () => platform.value,
  run: (engine, pattern, text, signal) => runRegex(engine, pattern, text, 'match', signal),
  onStart: clearTest,
  onBusyChange: syncTestButton,
});

let personal = loadPersonalData();
const selectedTags = new Set();
const tagControls = new Map();
let selected;
let draft;
let validating = false;
let entries = [];
let backPlatform;
let testVersion = 0;
let currentMatches;
let linked = false;

function selectTestingTab(selectedTab) {
  for (const tab of testingTabs) {
    const active = tab === selectedTab;
    tab.setAttribute('aria-selected', active);
    tab.tabIndex = active ? 0 : -1;
    byId(tab.getAttribute('aria-controls')).hidden = !active;
  }
}

for (const [index, tab] of testingTabs.entries()) {
  tab.addEventListener('click', () => selectTestingTab(tab));
  tab.addEventListener('keydown', event => {
    const destinations = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 };
    if (!Object.hasOwn(destinations, event.key)) return;
    const next = testingTabs[destinations[event.key]];
    event.preventDefault();
    selectTestingTab(next);
    next.focus();
  });
}

function button(text, act) {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = text;
  control.addEventListener('click', act);
  return control;
}

function patternUrl(id, engine) {
  const url = new URL('./', location.href);
  if (tryPanePreference === '1' || tryPanePreference === '0') url.searchParams.set('trypane', tryPanePreference);
  if (id) url.searchParams.set('pattern', id);
  if (pythonTryPanePreference === '1' || pythonTryPanePreference === '0') {
    url.searchParams.set('trypane-python', pythonTryPanePreference);
  }
  if (javascriptTryPanePreference === '1' || javascriptTryPanePreference === '0') {
    url.searchParams.set('trypane-js', javascriptTryPanePreference);
  }
  if (pcre2TryPanePreference === '1' || pcre2TryPanePreference === '0') {
    url.searchParams.set('trypane-pcre2', pcre2TryPanePreference);
  }
  if (goTryPanePreference === '0') url.searchParams.set('trypane-go', '0');
  if (engine !== 'csharp') url.searchParams.set('platform', engine);
  return url;
}

function save(data, status) {
  try {
    savePersonalData(data);
    personal = data;
    return true;
  } catch {
    status.textContent = 'Your changes couldn’t be saved in this browser.';
    return false;
  }
}

function updateTagOptions() {
  const names = new Map();
  for (const raw of [...patterns.flatMap(entry => entry.tags), ...Object.values(personal.tags).flat()]) {
    const name = cleanTag(raw);
    if (name && !names.has(tagKey(name))) names.set(tagKey(name), name);
  }
  for (const key of selectedTags) if (!names.has(key)) selectedTags.delete(key);
  tagControls.clear();
  tagOptions.replaceChildren();
  for (const [key, name] of [...names].sort((left, right) => left[1].localeCompare(right[1]))) {
    const label = document.createElement('label');
    const control = document.createElement('input');
    control.type = 'checkbox';
    control.addEventListener('change', () => {
      if (control.checked) selectedTags.add(key);
      else selectedTags.delete(key);
      renderResults();
    });
    label.append(control, name);
    const row = document.createElement('div');
    row.className = 'tag-filter-row';
    row.append(label);
    if (!systemTags.has(key)) {
      const remove = button('Delete', () => deletePersonalTag(key, name));
      remove.setAttribute('aria-label', 'Delete tag ' + name + ' from all patterns');
      row.append(remove);
    }
    tagOptions.append(row);
    tagControls.set(key, { control, name });
  }
  byId('no-tags').hidden = Boolean(names.size);
}

function deletePersonalTag(key, name) {
  if (systemTags.has(key) || !window.confirm('Delete the tag "' + name + '" from all patterns?')) return;
  const tags = Object.fromEntries(Object.entries(personal.tags)
    .map(([id, labels]) => [id, labels.filter(tag => tagKey(tag) !== key)])
    .filter(([, labels]) => labels.length));
  if (!save({ ...personal, tags }, tagManagementStatus)) return;
  updateTagOptions();
  renderResults();
  if (selected) renderPersonal();
  focusTagPicker();
  tagManagementStatus.textContent = 'Deleted the tag "' + name + '".';
}

function filterChip(label, remove, focus) {
  const item = document.createElement('li');
  const chip = button(label + ' ×', () => {
    remove();
    renderResults();
    focus();
  });
  chip.setAttribute('aria-label', 'Remove filter ' + label);
  item.append(chip);
  chips.append(item);
}

function focusTagPicker() {
  const picker = tagOptions.closest('details');
  const outer = picker.closest('.search-filters');
  (outer.open ? picker : outer).querySelector(':scope > summary').focus();
}

function allPatterns() {
  return [...patterns, ...personal.customPatterns];
}

function renderResults() {
  chips.replaceChildren();
  for (const [key, { control, name }] of tagControls) {
    control.checked = selectedTags.has(key);
    if (control.checked) filterChip('Tag · ' + name, () => selectedTags.delete(key), focusTagPicker);
  }
  if (favoritesOnly.checked) filterChip('Favorites', () => { favoritesOnly.checked = false; }, () => {
    const panel = favoritesOnly.closest('details');
    (panel.open ? favoritesOnly : panel.querySelector('summary')).focus();
  });
  chips.hidden = !chips.childElementCount;

  const query = search.value.trim().toLowerCase();
  entries = findTaggedSnippets(allPatterns(), personal.tags, selectedTags)
    .filter(entry => !favoritesOnly.checked || personal.favorites.includes(entry.id))
    .filter(entry => [entry.title, entry.description ?? '', ...Object.values(entry.expressions)].some(text => text.toLowerCase().includes(query)))
    .sort((left, right) => Number(personal.favorites.includes(right.id)) - Number(personal.favorites.includes(left.id))
      || left.title.localeCompare(right.title));

  byId('pattern-count').textContent = '(' + entries.length + ')';
  byId('empty-patterns').hidden = Boolean(entries.length);
  const selectedIndex = entries.indexOf(selected);
  previous.disabled = selectedIndex <= 0;
  next.disabled = selectedIndex < 0 || selectedIndex >= entries.length - 1;
  results.replaceChildren(...entries.map(entry => {
    const row = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'result';
    link.href = patternUrl(entry.id, platform.value);
    if (selected === entry) link.setAttribute('aria-current', 'page');
    const caption = document.createElement('span');
    caption.className = 'result-caption';
    caption.textContent = entry.title;
    if (personal.favorites.includes(entry.id)) {
      const star = document.createElement('span');
      star.className = 'result-star';
      star.setAttribute('role', 'img');
      star.setAttribute('aria-label', 'Favorite');
      star.textContent = '★';
      caption.prepend(star);
    }
    link.append(caption);
    if (entry.source === 'custom') {
      const kind = document.createElement('span');
      kind.className = 'muted';
      kind.textContent = 'Custom';
      link.append(kind);
    }
    link.addEventListener('click', event => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openPattern(entry);
    });
    row.append(link);
    return row;
  }));
}

function openPattern(entry, step = false) {
  if (validating) return;
  if (draft && !window.confirm('Discard the unsaved pattern changes?')) return;
  draft = undefined;
  const url = patternUrl(entry.id, platform.value);
  if (url.href !== location.href) {
    if (step && linked) history.replaceState(history.state, '', url);
    else history.pushState({ regexResults: !linked }, '', url);
  }
  linked = true;
  renderDetail(entry);
  renderResults();
  byId('pattern-title').focus();
}

for (const [control, offset] of [[previous, -1], [next, 1]]) {
  control.addEventListener('click', () => {
    const index = entries.indexOf(selected);
    if (index >= 0 && entries[index + offset]) openPattern(entries[index + offset], true);
  });
}

function activeExpression() {
  return (draft ?? selected)?.expressions[platform.value] ?? '';
}

function syncTestButton() {
  testButton.disabled = validating || casePanel.busy || !activeExpression() || (loadingTryPane && useTryPane(platform.value));
}

function clearTest() {
  testVersion++;
  syncTryPane?.reset();
  testStatus.textContent = '';
  matchOutput.hidden = true;
  currentMatches = undefined;
  syncTestButton();
}

function renderPersonal() {
  favorite.setAttribute('aria-pressed', personal.favorites.includes(selected.id));
  const catalogTags = selected.tags ?? [];
  const savedTags = personal.tags[selected.id] ?? [];
  const catalogKeys = new Set(catalogTags.map(tagKey));
  const personalOnly = savedTags.filter(tag => !catalogKeys.has(tagKey(tag)));
  const labels = catalogTags.map(name => {
    const item = document.createElement('li');
    item.className = 'catalog-tag';
    const text = document.createElement('span');
    text.textContent = name;
    item.append(text);
    return item;
  });
  byId('pattern-tags').replaceChildren(...labels, ...personalOnly.map(name => {
    const item = document.createElement('li');
    const text = document.createElement('span');
    text.textContent = name;
    const remove = button('×', () => {
      setTags((personal.tags[selected.id] ?? []).filter(tag => tagKey(tag) !== tagKey(name)));
      byId('toggle-tag-editor').focus();
    });
    remove.setAttribute('aria-label', 'Remove tag ' + name);
    item.append(text, remove);
    return item;
  }));
}

function setTags(names) {
  if (!save({ ...personal, tags: { ...personal.tags, [selected.id]: names } }, detailStatus)) return false;
  updateTagOptions();
  renderPersonal();
  renderResults();
  return true;
}

function setTagEditor(open) {
  tagEditor.hidden = !open;
  byId('toggle-tag-editor').setAttribute('aria-expanded', open);
  if (!open) tagName.value = '';
}

function showEditor(editing) {
  const custom = selected?.source === 'custom';
  const controls = {
    'pattern-name-field': !editing,
    'pattern-editor-actions': !editing,
    'custom-expression': !editing,
    'pattern-display': editing,
    'pattern-notes': editing || custom,
    'back-to-results': editing,
    'detail-tags': editing,
    'copy-link': editing,
    'copy-pattern': editing,
    'favorite': editing,
    'edit-pattern': editing || !custom,
    'delete-pattern': editing || !custom,
    'duplicate-pattern': editing,
    'example-picker': editing || custom,
  };
  for (const [id, hidden] of Object.entries(controls)) byId(id).hidden = hidden;
  byId('pcre2-note').hidden = platform.value !== 'pcre2';
  for (const [engine, flag] of [['python', 'trypane-python'], ['javascript', 'trypane-js'],
    ['pcre2', 'trypane-pcre2'], ['go', 'trypane-go']]) {
    const note = byId(engine + '-runner-note');
    note.hidden = platform.value !== engine || !useTryPane(engine);
    if (note.hidden) continue;
    const previousRunner = byId('previous-' + engine + '-runner');
    const url = patternUrl(selected?.id, engine);
    url.searchParams.set(flag, '0');
    previousRunner.href = url.href;
    previousRunner.target = editing ? '_blank' : '_self';
  }
  byId('go-note').hidden = platform.value !== 'go';
  detail.querySelector('.pattern-navigation').hidden = editing;
  newPattern.disabled = editing;
  detail.classList.toggle('editing-pattern', editing);
}

function renderDraft() {
  detail.hidden = false;
  document.querySelector('.regex-reference').classList.add('mobile-detail');
  showEditor(true);
  byId('copy-fallback').hidden = true;
  byId('pattern-title').textContent = draft.isNew ? 'New custom pattern' : 'Edit custom pattern';
  customTitle.value = draft.title;
  customExpression.value = activeExpression();
  customExpression.removeAttribute('aria-invalid');
  editorStatus.textContent = '';
  clearTest();
  casePanel.render(draft.testCases, true);
  syncRegexPane();
}

function renderRecipe(entry, changed) {
  const details = byId('recipe-usage');
  const edge = examplePicker.querySelector('[value="edge"]');
  const { recipe, examples } = entry;
  details.hidden = !recipe;
  edge.hidden = edge.disabled = !recipe;
  if (changed) details.open = false;
  if (!recipe) return;

  edge.textContent = 'Edge case · ' + JSON.stringify(examples.edge);
  const captures = recipe.captures.map((label, index) => {
    const item = document.createElement('li');
    item.textContent = 'Group ' + (index + 1) + ' · ' + label + ' · ' + JSON.stringify(recipe.matchGroups[index]);
    return item;
  });
  byId('recipe-captures').replaceChildren(...captures);
  byId('recipe-edge').textContent = 'Edge case ' + JSON.stringify(examples.edge)
    + (recipe.edgeGroups ? ' captures ' + recipe.edgeGroups.map(value => JSON.stringify(value)).join(', ') + '.' : ' gives no match.');
  byId('recipe-code').textContent = recipeUsage(platform.value, activeExpression(), examples.match);
}

function renderDetail(entry) {
  const changed = entry !== selected;
  selected = entry;
  detail.hidden = !entry;
  document.querySelector('.regex-reference').classList.toggle('mobile-detail', Boolean(entry && linked));
  if (!entry) return;
  showEditor(false);
  editorStatus.textContent = '';
  clearTest();
  if (changed) {
    selectTestingTab(testingTabs[0]);
    input.value = entry.examples?.match ?? '';
    setTagEditor(false);
  }
  detailStatus.textContent = '';
  byId('copy-fallback').hidden = true;
  byId('pattern-title').textContent = entry.title;
  byId('pattern-description').textContent = entry.description ?? '';
  const expression = activeExpression();
  const source = byId('pattern-source');
  source.textContent = expression || 'Not provided';
  source.classList.toggle('pattern-placeholder', !expression);
  byId('copy-pattern').disabled = !expression;
  byId('pattern-mode').textContent = entry.mode === 'whole' ? 'Validates the whole input' : 'Finds the first match within the input';
  examplePicker.options[1].textContent = 'Match · ' + JSON.stringify(entry.examples?.match ?? '');
  examplePicker.options[2].textContent = 'No match · ' + JSON.stringify(entry.examples?.noMatch ?? '');
  examplePicker.value = '';
  renderRecipe(entry, changed);
  casePanel.render(entry.testCases, false);
  renderPersonal();
  syncRegexPane();
}

function readLocation() {
  draft = undefined;
  selectTestingTab(testingTabs[0]);
  const query = new URLSearchParams(location.search);
  const engine = backPlatform ?? query.get('platform');
  platform.value = Object.hasOwn(platforms, engine) ? engine : 'csharp';
  const entry = allPatterns().find(pattern => pattern.id === query.get('pattern'));
  if (backPlatform) {
    backPlatform = undefined;
    history.replaceState(history.state, '', patternUrl(entry?.id, platform.value));
  }
  linked = Boolean(entry);
  renderDetail(entry ?? patterns[0]);
  renderResults();
}

search.addEventListener('input', renderResults);
favoritesOnly.addEventListener('change', renderResults);
function changePlatform(engine) {
  platform.value = engine;
  if (draft) {
    renderDraft();
    return;
  }
  history.replaceState(history.state, '', patternUrl(linked ? selected.id : null, engine));
  renderDetail(selected);
  renderResults();
}

platform.addEventListener('change', () => changePlatform(platform.value));
window.addEventListener('popstate', () => {
  const returning = Boolean(backPlatform);
  readLocation();
  if (returning) byId('pattern-list-title').focus();
});
byId('back-to-results').addEventListener('click', () => {
  if (history.state?.regexResults) {
    backPlatform = platform.value;
    history.back();
    return;
  }
  history.replaceState(null, '', patternUrl(null, platform.value));
  readLocation();
  byId('pattern-list-title').focus();
});

function beginDraft(entry, duplicate = false) {
  if (validating) return;
  const isNew = !entry || duplicate;
  draft = {
    isNew,
    id: isNew ? 'custom-' + crypto.randomUUID() : entry.id,
    title: duplicate ? (entry.title + ' copy').slice(0, 100) : entry?.title ?? '',
    expressions: { ...entry?.expressions },
    testCases: (entry?.testCases ?? []).map(testCase => ({ ...testCase })),
  };
  if (isNew) input.value = '';
  renderDraft();
  customTitle.focus();
}

newPattern.addEventListener('click', () => beginDraft());
byId('edit-pattern').addEventListener('click', () => beginDraft(selected));
byId('duplicate-pattern').addEventListener('click', () => beginDraft(selected, true));
byId('cancel-pattern').addEventListener('click', readLocation);
customTitle.addEventListener('input', () => { draft.title = customTitle.value; });
customExpression.addEventListener('input', () => {
  draft.expressions[platform.value] = customExpression.value;
  customExpression.removeAttribute('aria-invalid');
  editorStatus.textContent = '';
  clearTest();
  casePanel.invalidate();
});

function setValidating(value) {
  validating = value;
  savePattern.disabled = value;
  customTitle.disabled = value;
  customExpression.disabled = value;
  platform.disabled = value;
  byId('cancel-pattern').disabled = value;
  byId('import-backup').disabled = value;
  casePanel.lock(value);
  clearTest();
}

async function runRegex(engine, pattern, text, mode, signal) {
  if (useTryPane(engine)) {
    const module = await loadTryPane();
    if (signal?.aborted) return { status: 'canceled' };
    if (module && !tryPaneRunners.has(engine)) {
      tryPaneRunners.set(engine, module.createTryPaneRegexRunner(engine));
    }
    const runner = tryPaneRunners.get(engine);
    if (runner) return runner(pattern, text, mode, signal);
  }
  return runners[engine](pattern, text, mode);
}

async function validateExpressions(expressions) {
  for (const [engine, label] of Object.entries(platforms)) {
    const expression = expressions[engine];
    if (!expression) continue;
    const result = await runRegex(engine, expression, '', 'validate');
    if (result.status === 'valid') continue;
    return {
      engine,
      invalid: result.status === 'invalid',
      message: label + ' · ' + (result.status === 'invalid' ? result.message : 'The runner couldn’t validate this expression. Try again.'),
    };
  }
  return null;
}

savePattern.addEventListener('click', async () => {
  if (!draft || validating) return;
  const current = draft;
  const title = current.title.trim();
  if (!title) {
    editorStatus.textContent = 'Enter a pattern title.';
    customTitle.focus();
    return;
  }
  if (!Object.values(current.expressions).some(Boolean)) {
    editorStatus.textContent = 'Enter a pattern for at least one platform.';
    customExpression.focus();
    return;
  }
  let testCases;
  try {
    testCases = readTestCases(current.testCases);
  } catch (error) {
    editorStatus.textContent = error.message;
    return;
  }

  setValidating(true);
  editorStatus.textContent = 'Validating patterns…';
  const failure = await validateExpressions(current.expressions);
  setValidating(false);
  if (draft !== current) return;
  if (failure) {
    changePlatform(failure.engine);
    customExpression.setAttribute('aria-invalid', failure.invalid);
    editorStatus.textContent = failure.message;
    customExpression.focus();
    return;
  }
  const entry = { id: current.id, source: 'custom', title, expressions: current.expressions, testCases };
  const customPatterns = current.isNew
    ? [...personal.customPatterns, entry]
    : personal.customPatterns.map(item => item.id === entry.id ? entry : item);
  if (!save({ ...personal, customPatterns }, editorStatus)) return;
  draft = undefined;
  openPattern(entry, !current.isNew);
});

byId('delete-pattern').addEventListener('click', () => {
  if (validating) return;
  const { id } = selected;
  if (!window.confirm('Delete this custom pattern?')) return;
  const tags = { ...personal.tags };
  delete tags[id];
  if (!save({
    tags,
    favorites: personal.favorites.filter(item => item !== id),
    customPatterns: personal.customPatterns.filter(item => item.id !== id),
  }, detailStatus)) return;
  history.replaceState(null, '', patternUrl(null, platform.value));
  updateTagOptions();
  readLocation();
  byId('pattern-list-title').focus();
});

favorite.addEventListener('click', () => {
  const id = selected.id;
  const favorites = personal.favorites.includes(id) ? personal.favorites.filter(item => item !== id) : [...personal.favorites, id];
  if (save({ ...personal, favorites }, detailStatus)) {
    detailStatus.textContent = '';
    renderPersonal();
    renderResults();
  }
});
byId('toggle-tag-editor').addEventListener('click', () => {
  setTagEditor(tagEditor.hidden);
  if (!tagEditor.hidden) tagName.focus();
});
tagEditor.addEventListener('submit', event => {
  event.preventDefault();
  const name = cleanTag(tagName.value);
  const current = personal.tags[selected.id] ?? [];
  if (systemTags.has(tagKey(name))) {
    detailStatus.textContent = 'That name is reserved for a system tag.';
    return;
  }
  if (!name || current.some(tag => tagKey(tag) === tagKey(name))) {
    detailStatus.textContent = name ? 'That tag is already added.' : 'Enter a tag name.';
    return;
  }
  if (setTags([...current, name])) {
    detailStatus.textContent = '';
    setTagEditor(false);
    byId('toggle-tag-editor').focus();
  }
});

async function copy(value, label) {
  byId('copy-fallback').hidden = true;
  try {
    await navigator.clipboard.writeText(value);
    clearTimeout(toastTimer);
    toast.textContent = label + ' copied.';
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 2200);
  } catch {
    const field = byId('copy-value');
    field.value = value;
    byId('copy-fallback').hidden = false;
    field.focus();
    field.select();
  }
}

byId('copy-pattern').addEventListener('click', () => copy(activeExpression(), 'Pattern'));
byId('copy-link').addEventListener('click', () => copy(patternUrl(selected.id, platform.value).href, 'Link'));
byId('copy-recipe-code').addEventListener('click', () => copy(byId('recipe-code').textContent, 'Usage example'));
examplePicker.addEventListener('change', () => {
  const choice = examplePicker.value;
  if (!choice) return;
  input.value = selected.examples[choice];
  examplePicker.value = '';
  clearTest();
  input.focus();
});
input.addEventListener('input', clearTest);
matchMode.addEventListener('change', clearTest);

function highlightMatches(text, matches) {
  const preview = document.createDocumentFragment();
  let cursor = 0;
  for (const { index, text: match } of matches) {
    const end = index + match.length;
    // Some engine matches can consume only part of a UTF-8 character.
    if (index < cursor || end > text.length || text.slice(index, end) !== match) continue;
    preview.append(text.slice(cursor, index));
    const mark = document.createElement('mark');
    mark.textContent = match || '∅';
    if (!match) mark.setAttribute('aria-label', 'Empty match at index ' + index);
    preview.append(mark);
    cursor = end;
  }
  preview.append(text.slice(cursor));
  highlightedInput.replaceChildren(preview);
}

function inspectMatch() {
  const { matches, groupNumbers } = currentMatches;
  const match = matches[Number(matchPicker.value)];
  const describe = value => value === null ? 'unmatched' : JSON.stringify(value);
  matchResult.textContent = [
    'Matched ' + JSON.stringify(match.text) + ' at index ' + match.index,
    ...match.groups.map((value, index) => 'Group ' + (groupNumbers?.[index] ?? index + 1) + ' · ' + describe(value)),
    ...match.named.map(({ name, value }) => 'Name ' + name + ' · ' + describe(value)),
  ].join('\n');
}

matchPicker.addEventListener('change', inspectMatch);

function showMatches(result, text) {
  currentMatches = result;
  highlightMatches(text, result.matches);
  matchPicker.replaceChildren(...result.matches.map(({ index }, matchIndex) =>
    new Option('Match ' + (matchIndex + 1) + ' · index ' + index, matchIndex)));
  matchPicker.selectedIndex = 0;
  byId('match-picker-row').hidden = result.matches.length < 2;
  inspectMatch();
  matchOutput.hidden = false;
}

byId('try-it').addEventListener('submit', async event => {
  event.preventDefault();
  if ((loadingTryPane || syncTryPane) && useTryPane(platform.value)) return;
  if (casePanel.busy) return;
  clearTest();
  const expression = activeExpression();
  if (!expression || validating) return;
  const version = testVersion;
  const engine = platform.value;
  const mode = matchMode.value;
  const text = input.value;
  testButton.disabled = true;
  testStatus.textContent = 'Running ' + platforms[engine] + '…';
  const result = await runners[engine](expression, text, mode);
  if (version !== testVersion) return;
  testButton.disabled = false;
  if (result.status === 'match') {
    const count = result.matches.length;
    testStatus.textContent = mode === 'match' ? 'Match.' : result.truncated
      ? 'Showing the first ' + count + ' matches.'
      : count + (count === 1 ? ' match.' : ' matches.');
    showMatches(result, text);
    return;
  }
  const labels = {
    invalid: result.message,
    'no-match': 'No match.',
    timeout: 'The match timed out. Try shorter text.',
    limit: 'The match reached a PCRE2 engine limit. Try a simpler pattern or shorter text.',
    'load-error': 'The runner couldn’t load. Try again.',
  };
  testStatus.textContent = labels[result.status] ?? 'The runner couldn’t complete the test.';
});

const countLabel = (count, noun) => count + ' ' + (count === 1 ? noun : noun + 's');

const filename = 'codefolio-regex-backup.json';
function backup() {
  const { count, json } = exportRegexBackup(personal);
  backupStatus.textContent = count ? '' : 'Add a custom pattern, tag, or favorite to create a backup.';
  return count ? json : null;
}

byId('export-backup').addEventListener('click', () => {
  const json = backup();
  if (!json) return;
  const href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const download = document.createElement('a');
  download.href = href;
  download.download = filename;
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
  backupStatus.textContent = 'Regex backup exported.';
});
byId('import-backup').addEventListener('click', () => backupFile.click());
backupFile.addEventListener('change', async () => {
  const file = backupFile.files[0];
  backupFile.value = '';
  if (!file || validating) return;
  try {
    setValidating(true);
    const imported = readRegexBackup(await file.text());
    backupStatus.textContent = 'Validating backup…';
    for (const entry of imported.customPatterns) {
      const failure = await validateExpressions(entry.expressions);
      if (failure) throw new Error(entry.title + ' · ' + failure.message);
    }
    const merged = mergeRegexBackup(personal, imported);
    if (!save(merged.data, backupStatus)) return;
    updateTagOptions();
    renderPersonal();
    renderResults();
    backupStatus.textContent = 'Imported ' + countLabel(merged.patternsAdded, 'pattern') + ', '
      + countLabel(merged.tagsAdded, 'tag') + ', and ' + countLabel(merged.favoritesAdded, 'favorite') + '.'
      + (merged.conflicts ? ' Kept ' + merged.conflicts + ' existing patterns with conflicting IDs.' : '')
      + (merged.unavailable ? ' Skipped ' + merged.unavailable + ' items for unavailable patterns.' : '');
  } catch (error) {
    backupStatus.textContent = error.message;
  } finally {
    setValidating(false);
  }
});
byId('share-backup').addEventListener('click', async () => {
  const json = backup();
  if (!json) return;
  const fallback = 'Use Export to download the JSON file and attach it in your app.';
  try {
    const data = { title: 'CodeFolio Regex backup', files: [new File([json], filename, { type: 'application/json' })] };
    if (!navigator.share || !navigator.canShare?.(data)) {
      backupStatus.textContent = fallback;
      return;
    }
    await navigator.share(data);
    backupStatus.textContent = 'Finish sharing in the app you chose.';
  } catch (error) {
    backupStatus.textContent = error.name === 'AbortError' ? 'Sharing canceled.' : fallback;
  }
});

function syncRegexPane() {
  if (syncTryPane) syncTryPane();
  else if (useTryPane(platform.value)) void loadTryPane();
}

function loadTryPane() {
  if (tryPaneModule) return tryPaneModule;
  loadingTryPane = true;
  syncTestButton();
  tryPaneModule = import('./trypane-host.mjs?v=trypane-preview-9').then(module => {
    syncTryPane = module.createTryPanePreview({
      pattern: activeExpression,
      input,
      mode: matchMode,
      platform,
      enabled: useTryPane,
      busy: () => validating || casePanel.busy,
      root: byId('trypane-preview-root'),
      runButton: testButton,
      outcome: byId('test-outcome'),
    });
    syncTryPane();
    return module;
  }).catch(() => {
    if (useTryPane(platform.value)) {
      testStatus.textContent = 'TryPane could not load. The previous runner is available.';
    }
    return undefined;
  }).finally(() => {
    loadingTryPane = false;
    syncTestButton();
  });
  return tryPaneModule;
}

updateTagOptions();
readLocation();
