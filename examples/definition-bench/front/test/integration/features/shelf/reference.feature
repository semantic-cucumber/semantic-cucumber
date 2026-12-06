Feature: The shelf, played with the reference definitions

  Each family twice: the effect produced must pass, the effect withheld must fail; a check of absence the other way round.

  Background:
    Given Vera is a visitor

  @family:shown @effect
  Scenario: An item shown is seen
    When the visitor shows the lamp
    Then the shelf lists "Lamp"

  @family:shown @withheld
  Scenario: An item withheld is not seen
    When the visitor shows the lamp, which the bench withholds
    Then the shelf lists "Lamp"

  @family:appears @effect
  Scenario: A notice that appears is seen
    When the visitor saves
    Then a save is notified

  @family:appears @withheld
  Scenario: A notice withheld is not seen
    When the visitor saves, which the bench withholds
    Then a save is notified

  @family:gone @effect
  Scenario: A welcome dismissed is gone
    When the visitor dismisses the welcome
    Then the welcome is gone

  @family:gone @withheld
  Scenario: A welcome kept is not gone
    When the visitor dismisses the welcome, which the bench withholds
    Then the welcome is gone

  @family:appears-loaded @effect
  Scenario: A welcome shown from the loading, then renewed, is seen anew
    When the visitor is greeted again
    Then a new welcome is shown

  @family:appears-loaded @withheld
  Scenario: A welcome shown from the loading and left as it is is not seen anew
    When the visitor is greeted again, which the bench withholds
    Then a new welcome is shown

  @family:gone-late @effect
  Scenario: A welcome rendered after a call, dismissed, is gone
    When the visitor dismisses the late welcome
    Then the late welcome is gone

  @family:gone-late @withheld
  Scenario: A welcome rendered after a call, kept, is not gone
    When the visitor dismisses the late welcome, which the bench withholds
    Then the late welcome is gone

  @family:appears-late @effect
  Scenario: A welcome rendered after a call, then renewed, is seen anew
    When the visitor is greeted again late
    Then a new late welcome is shown

  @family:appears-late @withheld
  Scenario: A welcome rendered after a call and left as it is is not seen anew
    When the visitor is greeted again late, which the bench withholds
    Then a new late welcome is shown

  @family:route @effect
  Scenario: A visit finished ends on the last page
    When the visitor finishes
    Then the visit ends on the last page

  @family:route @withheld
  Scenario: A visit not finished stays on the shelf
    When the visitor finishes, which the bench withholds
    Then the visit ends on the last page

  @family:storage @effect
  Scenario: A choice remembered is kept by the browser
    When the visitor remembers the lamp
    Then the browser keeps the choice "lamp"

  @family:storage @withheld
  Scenario: A choice withheld is not kept
    When the visitor remembers the lamp, which the bench withholds
    Then the browser keeps the choice "lamp"

  @family:not-shown @effect
  Scenario: No lamp is listed when none is shown
    When the visitor shows the lamp, which the bench withholds
    Then the shelf lists no lamp

  @family:not-shown @withheld
  Scenario: A lamp shown is listed
    When the visitor shows the lamp
    Then the shelf lists no lamp
