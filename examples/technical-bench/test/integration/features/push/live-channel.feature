Feature: A push channel that drops is never read as a silence

  The library opens a connection to the service's stream of Server-Sent Events for each scenario. If the
  service ends it, nothing pushed afterwards is received: the scenario fails, naming the cut, instead of
  reading the channel as empty. The library does not reconnect. If the service refuses it, the scenario goes
  on, and only a check on the channel fails, naming the refusal.

  Background:
    Given Ada is a client

  # Also played by `npm run ti:own-driver`, on a push client the project wrote and gave to withPush.
  @own-driver
  Scenario: A pushed alert is read from the channel
    When Ada raises the alert "boiler offline"
    Then Ada receives 202
    And the alert "boiler offline" is pushed

  # Played alone by `npm run ti:cut`, which expects it to fail: the cut must fail the run, never pass for a silence.
  @cut
  Scenario: A channel the service ends is never read as a silence
    When Ada has the service cut its live channel
    And Ada raises the alert "boiler offline"
    Then no alert is pushed

  # Played alone by `npm run ti:refused-channel`: the first passes, the second fails naming the refusal.
  @refused-channel
  Scenario: A scenario that does not read a refused channel still passes
    When Ada raises the alert "boiler offline"
    Then Ada receives 202

  @refused-channel
  Scenario: A check on a refused channel fails, never read as a silence
    When Ada raises the alert "boiler offline"
    Then no alert is pushed
