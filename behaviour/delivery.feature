Feature: Deliver messages to an idle Codex parent

  @UC-CODEX-7
  Scenario: A lost knock and repeated notices still yield one submission
    Given an idle parent and a sibling waiting for permission
    When two coordinators write and the knock is lost
    Then the safety check and duplicate knocks submit one batch

  @UC-CODEX-7
  Scenario: Permission requested during a paste
    Given an idle parent and a sibling waiting for permission
    When a permission prompt interrupts delivery
    Then the module sends no Enter and does not repeat the paste

  @UC-CODEX-7
  Scenario: Stop requested during a paste
    Given an idle parent and a sibling waiting for permission
    When a stop interrupts delivery
    Then the module sends no Enter and does not repeat the paste

  @UC-CODEX-7
  Scenario: Transport failure after accepting a paste
    Given an idle parent and a sibling waiting for permission
    When the paste outcome is unknown
    Then the module sends no Enter and does not repeat the paste

  @UC-CODEX-7
  Scenario: Terminal replacement during a paste
    Given an idle parent and a sibling waiting for permission
    When the terminal changes during delivery
    Then the module sends no Enter and does not repeat the paste

  @UC-CODEX-7
  Scenario: Conversation replacement during a paste
    Given an idle parent and a sibling waiting for permission
    When the session changes during delivery
    Then the module sends no Enter and does not repeat the paste

  @UC-CODEX-7
  Scenario: Failure before the host advances its cursor
    Given an idle parent and a sibling waiting for permission
    When a read fails before taking the messages
    Then the safety check and duplicate knocks submit one batch

  @UC-CODEX-7
  Scenario: Ambiguous submission survives a delivery loop restart
    Given an idle parent and a sibling waiting for permission
    When the terminal disconnects after accepting Enter
    Then the outcome stays unknown without another submission

  @UC-CODEX-7
  Scenario: A confirmed rejection can be retried after restart
    Given an idle parent and a sibling waiting for permission
    When permission is required after claim and delivery restarts after the prompt closes
    Then the safety check and duplicate knocks submit one batch

  @UC-CODEX-7
  Scenario: Terminal closure before exit notification
    Given an idle parent and a sibling waiting for permission
    When the terminal closes before its exit event
    Then the module sends no Enter and does not repeat the paste

  @UC-CODEX-7
  Scenario: Interrupt returns the session to idle
    Given an idle parent and a sibling waiting for permission
    When Codex reports an interruption during delivery
    Then the module sends no Enter and does not repeat the paste

  @UC-CODEX-7
  Scenario: An outstanding question narrows the preview across pages
    Given an idle parent and a sibling waiting for permission
    Then only the direct answer after a full page of notices is submitted once

  @UC-CODEX-7
  Scenario: Working temporarily prevents delivery
    Given an idle parent and a sibling waiting for permission
    When the parent becomes idle after a suppressed preview
    Then the safety check and duplicate knocks submit one batch

  @UC-CODEX-7
  Scenario: A fresh preview does not authorize submission
    Given an idle parent and a sibling waiting for permission
    When the host refuses the first claim after the parent becomes idle
    Then the session waits for a successful claim before submitting
