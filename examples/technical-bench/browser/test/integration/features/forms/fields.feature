Feature: Fields refused show the error the page links to them

  Scenario: A field named by aria-labelledby shows the error its aria-errormessage links
    Given Ada is a member
    When Ada validates the address with the reference "abc"
    Then the city is refused: "Enter a city"

  Scenario: A field refused without a message expected reads invalid
    Given Ada is a member
    When Ada validates the address with the reference "abc"
    Then the city is refused

  Scenario: The error of a field is every message its aria-describedby links
    Given Ada is a member
    When Ada validates the address with the reference "abc"
    Then the reference is refused: "Six letters Too short"

  Scenario: A field the browser's validation refuses once typed in reads invalid
    Given Ada is a member
    When Ada types the pin "ab" and moves on
    Then the pin is refused

  Scenario: A required field nobody typed in is not refused yet
    Given Ada is a member
    When Ada opens the fields
    Then the pin is not refused yet
