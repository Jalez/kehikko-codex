@UC-CODEX-3
@world:security
Feature: Only the person's own Kehikot is answered
  Kehikot starts the module with a launch key, and the module answers a program's call only when it carries it.
  The doors the module gives a Codex conversation take the key from its environment, never from its command line,
  which other programs of this user can list.

  Scenario: The module answers a program only with Kehikot's launch key
    Given Kehikot started the module with a launch key
    When a program on this computer asks the module for its tools without the key
    Then it is refused for want of the key: "did not carry its launch key"
    When it asks again with the key
    Then the module’s tools are listed

  Scenario: A conversation's doors carry the launch key, never on its command line
    Given Kehikot started the module with a launch key
    When the module gives a conversation the doors Kehikot hands it
    Then every door takes the launch key from the conversation’s environment
    And the launch key is not on the conversation’s command line
    And the conversation’s environment carries the launch key
