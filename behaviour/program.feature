@world:program
Feature: Work with Codex

  @UC-CODEX-6
  Scenario: Start and resume the selected conversation
    Given a new Codex conversation
    When I start Auth
    Then the initial launch uses the Codex start arguments
    When I reopen the recorded conversation
    Then the launch selects its exact session

  @UC-CODEX-6
  Scenario: Prepare without changing the project
    Given a new Codex conversation
    When the host requests a read-only launch
    Then the launch uses the Codex read-only controls

  @UC-CODEX-7
  Scenario: Follow the turn through a request for help
    Given a new Codex conversation
    When Codex reports activity, a request and the end of the turn
    Then the conversation works, needs me and finishes in order

  @UC-CODEX-8
  Scenario: Use a supported space setting and fall back on older versions
    Given Codex advertises auto
    When a space requests auto
    Then the requested mode is passed
    When an older copy advertises no modes
    And a space requests auto
    Then the launch leaves the program default alone

  @UC-CODEX-9
  Scenario: Read the invocation rule for a manual skill
    Given a module offers a manual skill
    When the session notes list it
    Then I see the command and who may invoke it

  @UC-CODEX-6
  Scenario: Keep an ambiguous brief out of command parsing
    Given a new Codex conversation
    When I start with the brief --help
    Then the brief is delivered as task text

  @UC-CODEX-10
  Scenario: Choose another conversation and control context
    Given the introduction is open beside a build conversation
    When I inspect the conversation menu
    Then I can switch, start or disconnect and inspect the notes
    And I can compact while clearing requires confirmation

  @UC-CODEX-11
  Scenario: Connect an unplaced conversation
    Given a new conversation, not connected yet
    When I inspect the footer
    Then the footer offers copy-here

  @UC-CODEX-11
  Scenario: Recover after the project moves
    Given the session ended, its folder renamed
    When I inspect the footer
    Then the footer offers restart-moved and dismiss-moved and resume

  @UC-CODEX-12
  Scenario: Inspect a failed installation and retry
    Given nothing connected, the program missing
    When I inspect the footer
    Then the footer offers install-log and try-again

  @UC-CODEX-7
  Scenario: Tell a restart from an intentional interruption
    Given the rollout ends during work
    Then the turn counts as cut off
    When I interrupt the turn before restarting
    Then the turn no longer needs recovery

  @UC-CODEX-7
  Scenario: Keep a wake message out of the step record
    Given I asked to check the login
    When a wake message follows my prompt
    Then the last personal prompt is still my request

  @UC-CODEX-10
  Scenario: Read the context meter after cached input
    Given a window of one hundred thousand tokens
    When Codex reports twenty thousand input tokens including five thousand cached
    Then the meter counts cached tokens once

  @UC-CODEX-8
  Scenario: Apply project model settings on launch
    Given I choose a project model
    When I request approval on demand
    Then Codex gets both overrides
