@UC-CODEX-2
@world:security
Feature: A module's edit guard holds a conversation's edits
  A module on the kehikko may refuse edits in a main checkout. Codex makes its file edits with apply_patch; the
  module's hook asks before every patch, and refuses one that adds, updates, deletes or moves a file into the
  project's main checkout with that module's words; patches in a worktree, or outside any checkout, go through.

  Background:
    Given the project is a git repository with a worktree "fix-login"
    And a module on the kehikko refuses edits in a main checkout: "Work in a worktree: git worktree add"
    And the module started "Fix the login" in "Auth"

  Scenario: A patch in the project's main checkout is refused with the module's words
    When "Fix the login" patches to update "src/a.ts" in the main checkout
    Then the edit is refused: "Work in a worktree: git worktree add"
    When "Fix the login" patches to add "src/b.ts" in the main checkout
    Then the edit is refused: "Work in a worktree: git worktree add"
    When "Fix the login" patches to delete "src/a.ts" in the main checkout
    Then the edit is refused: "Work in a worktree: git worktree add"
    When "Fix the login" patches to update "src/a.ts" by a path relative to the main checkout
    Then the edit is refused: "Work in a worktree: git worktree add"
    When "Fix the login" patches to move "a.ts" from the worktree "fix-login" into the main checkout
    Then the edit is refused: "Work in a worktree: git worktree add"

  Scenario: Patches in a worktree, or outside any checkout, go through
    When "Fix the login" patches to update "src/a.ts" in the worktree "fix-login"
    Then the edit goes through
    When "Fix the login" patches to add "note.md" outside any checkout
    Then the edit goes through
