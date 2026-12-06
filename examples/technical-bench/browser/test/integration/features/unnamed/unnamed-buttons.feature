Feature: Buttons without a name are told apart by their place

  The board shows buttons that hold an icon and no name: a closing cross, a bar of formatting icons each wrapped in
  its tooltip, two arrows side by side, a cross on each photo of a gallery. Two of them at two places are two actions.
  Those sharing a place, which nothing tells apart, are the copies of one.

  Scenario: A member makes a text bold and goes to the next photos
    Given Ada is a member
    When Ada makes a text bold and goes to the next photos
    Then the board shows its title
