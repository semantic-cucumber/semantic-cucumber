Feature: An action declared inside a container only the page can tell is the action the browser saw inside it

  The rows of the order list are found by CSS, and hold a « Cancel » no scenario clicks. A filters dialog has a
  « Cancel » of its own. A dialog found by its test id holds a confirm and a dismiss no scenario clicks either.

  Scenario: The order list shows its order
    Given Ada is a member
    When Ada opens the order list
    Then the order list shows the order "O-1001"
