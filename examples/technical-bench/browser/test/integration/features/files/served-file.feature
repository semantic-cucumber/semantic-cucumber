Feature: A mock answers with a file the page shows

  A front that sends its token in a header downloads its images by fetch and shows them through a blob address.
  The mock answers that call with the bytes of a file of the suite, under the type its extension tells.

  Scenario: The page shows the photo the mock served
    Given Ada is a member
    And the photo API serves the photo "7" from "fixtures/lighthouse.png"
    When Ada opens the photo page
    Then the page shows a photo 3 pixels wide

  Scenario: The page tells that the photo API was put down after it served the photo
    Given Ada is a member
    And the photo API serves the photo "7" from "fixtures/lighthouse.png"
    And the photo API is unavailable
    When Ada opens the photo page
    Then the page tells that the photo is unavailable
