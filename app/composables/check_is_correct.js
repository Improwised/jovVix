//function to check if answer provided by user in all questions are correct or not
export function isCorrectAnswer(selectedAnswer, correctAnswer) {
  // Function to parse and sort the answer string into an array
  function parseAndSort(answer) {
    return answer.length <= 2
      ? []
      : answer
          .slice(1, -1)
          .split(",")
          .map(Number)
          .sort((a, b) => a - b);
  }

  // Parse and sort both answers
  const selectedArray = parseAndSort(selectedAnswer);
  const correctArray = parseAndSort(correctAnswer);

  // Correct only when the picks are exactly the correct options. A single
  // answer question has one correct option, so this is the same as before.
  return (
    selectedArray.length > 0 &&
    selectedArray.length === correctArray.length &&
    selectedArray.every((value, i) => value === correctArray[i])
  );
}
