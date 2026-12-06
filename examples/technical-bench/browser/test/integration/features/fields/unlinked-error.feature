Feature: The error of a field the page does not link to it

  The page marks the field invalid and shows its message below it, without aria-errormessage or aria-describedby. The
  page declares where the message is shown, and the step reads it there.

  Scenario: A postcode refused is read with the message the page declares
    Given Ada is a member
    When Ada checks the postcode "ABC"
    Then the postcode is refused: "Enter a five-digit postcode"
