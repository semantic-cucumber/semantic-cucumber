Feature: A call of the act that no stub answers is told as an input not stubbed

  No step prepares the carrier's answer. The mock server answers its own 404, the service takes it for "no token", and
  the scenario passes thanks to a call it never prepared.

  Scenario: The carrier is asked for a token no step prepared
    Given Ada is a client
    When Ada asks for the carrier token, if it hands any
    Then Ada receives 200
    And Ada is given no carrier token
