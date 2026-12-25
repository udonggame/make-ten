// Korean IME may consume Enter as a composition commit without firing form submit.
// Lock the timer on the first physical Enter; read the answer after IME commits.
export function createAnswerInput({lock,commit,read,schedule=setTimeout,cancel=clearTimeout}){
  let composing=false,pending=null,job=null;
  function clearJob(){if(job!==null){cancel(job);job=null;}}
  function finish(ticket){if(pending!==ticket)return;clearJob();pending=null;composing=false;commit(ticket,read());}
  function defer(ticket,ms){clearJob();job=schedule(()=>finish(ticket),ms);}
  function queue(waitForComposition){
    if(pending)return;
    const ticket=lock();
    if(!ticket)return;
    pending=ticket;
    // Fallback covers IMEs that finalize before keydown or omit compositionend.
    defer(ticket,waitForComposition?180:0);
  }
  return {
    compositionStart(){composing=true;},
    compositionEnd(){composing=false;if(pending)defer(pending,0);},
    keyDown(e){
      if(e.key!=='Enter'&&e.code!=='Enter'&&e.code!=='NumpadEnter')return;
      const ime=composing||e.isComposing||e.keyCode===229;
      // Do not cancel the IME's own commit action.
      if(!ime)e.preventDefault();
      if(!e.repeat)queue(ime);
    },
    submit(e){e.preventDefault();queue(composing);},
    reset(){clearJob();pending=null;composing=false;}
  };
}
