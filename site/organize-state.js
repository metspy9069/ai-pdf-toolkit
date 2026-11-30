let manualOrder = '';
document.addEventListener('input', event => {
  if (event.target?.id === 'order') manualOrder = event.target.value;
});
document.addEventListener('dragend', event => {
  if (event.target?.closest?.('#organizePages')) manualOrder = '';
});
const observer = new MutationObserver(() => {
  const order = document.querySelector('#order');
  if (!order) manualOrder = '';
  else if (manualOrder && order.value !== manualOrder) order.value = manualOrder;
  const preview = document.querySelector('#visualPreview');
  if (preview?.textContent.includes('Preparing a visual preview')) {
    const ready = document.querySelector('#organizePages .page-card, #pageStage .stage-canvas, #visualPreview .image-card, #visualPreview .page-preview');
    if (ready) preview.replaceChildren();
  }
});
observer.observe(document.body, { childList: true, subtree: true });
