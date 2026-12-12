// history.back() is asynchronous: until popstate arrives the state still says "layer".
// A second close in that window must not go back again (it would leave the screen).
export function createLayerExit(history) {
  let leaving = false;
  return {
    leave() {
      if (leaving || !history.state?.layer) return;
      leaving = true;
      history.back();
    },
    settle() {
      leaving = false;
    },
  };
}
