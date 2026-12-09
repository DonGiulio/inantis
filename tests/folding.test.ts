import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findFolds } from '../src/web/folding.js';

test('finds nested multiline brace blocks with inclusive ends', () => {
  assert.deepEqual(findFolds(['function f() {', '  if (x) {', '    run();', '  }', '}'], 'file.ts'), new Map([[1, 3], [0, 4]]));
});

test('ignores braces in strings, line comments and multiline comments', () => {
  assert.deepEqual(findFolds(['function f() {', '  const s = "}"; // {', '  /* }', '     { */', '  run();', '}'], 'file.js'), new Map([[0, 5]]));
});

test('ignores unmatched and single-line braces', () => {
  assert.deepEqual(findFolds(['if (x) {', '  run();', 'const obj = {};', 'else {'], 'file.ts'), new Map());
});
test('folds Python suites by indentation including nested suites', () => {
  assert.deepEqual(findFolds(['def f():', '    if x:', '        run()', '    other()', '', 'after()'], 'file.py'), new Map([[1, 2], [0, 3]]));
});

test('ignores Python colons in strings, comments and incomplete suites', () => {
  assert.deepEqual(findFolds(['value = "if x:"', '# if x:', 'if x:', 'next()', 'text = """', 'if fake:', '    nope()', '"""'], 'file.py'), new Map());
});

test('does not fold multiline Python expressions as suites', () => {
  assert.deepEqual(findFolds(['value = (', '    {"key":', '     1}', ')', 'if ready:', '    go()'], 'file.py'), new Map([[4, 5]]));
});

test('counts a Python string literal as a suite body', () => {
  assert.deepEqual(findFolds(['def f():', '    \"\"\"Documentation.', '    Not code: {', '    \"\"\"', 'next()'], 'file.py'), new Map([[0, 3]]));
});

test('matches Ruby methods, conditionals and iterator blocks with their own ends', () => {
  const lines = [
    'class Directory', '  def users(active: true)', '    entries.filter_map do |entry|',
    '      if active', '        entry unless entry.disabled?', '      else', '        entry',
    '      end', '    end', '  end', 'end',
  ];
  assert.deepEqual(findFolds(lines, 'app/directory.rb'), new Map([[3, 7], [2, 8], [1, 9], [0, 10]]));
});

test('Ruby modifiers, inline blocks and endless definitions do not consume another end', () => {
  const lines = [
    'module Counters', '  def size = 1', '  def count(items = [])',
    '    return if items.empty?', '    remaining -= 1 while pending?', '    if done; return; end',
    '    while pending? do', '      consume', '    end', '  end', 'end',
    'def unfinished', '  consume',
  ];
  assert.deepEqual(findFolds(lines, 'counters.rb'), new Map([[6, 8], [2, 9], [0, 10]]));
});

test('Ruby comments, multiline literals and heredoc contents cannot close a method', () => {
  const lines = [
    'def text', '  # end', '  puts "begin', 'end', '"', '  words = %w(',
    'end', 'def fake', 'end', '  )', "  puts <<~'TEXT'", 'end', 'def fake', 'end', '  TEXT',
    '  /end/.match?(words.first)', 'end',
  ];
  assert.deepEqual(findFolds(lines, 'text.rb'), new Map([[0, 16]]));
});

test('Ruby embedded documentation and data sections are not code', () => {
  const lines = ['=begin', 'def example', 'end', '=end', 'def real', '  work', 'end', '__END__', 'def data', 'end'];
  assert.deepEqual(findFolds(lines, 'script.rb'), new Map([[4, 6]]));
});

test('ordinary Ruby string interpolation does not hide subsequent methods', () => {
  const lines = [
    'def title', '  "#{labels.fetch("title")}: #{count}"', 'end',
    'def pattern', '  /[a-z]', 'end', '/x', 'end',
  ];
  assert.deepEqual(findFolds(lines, 'renderer.rb'), new Map([[0, 2], [3, 7]]));
});
