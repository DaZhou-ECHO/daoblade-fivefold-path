const modes = ['local', 'throttled', 'interrupted'];
const background = '/static/sprites/world-v1/fire-hollow-mid.png';
const network = { latency: 150, downloadThroughput: 200000, uploadThroughput: 93750 };

async function configure({call, subscribe, pageURL}) {
  const mode = pageURL.searchParams.get('net') || 'local';
  if (!modes.includes(mode)) throw Error('Unknown weak-network mode: ' + mode);
  const interruptions = [];
  await call('Network.enable');
  await call('Network.setCacheDisabled', {cacheDisabled: true});
  if (mode !== 'local') {
    await call('Network.emulateNetworkConditionsByRule', {
      offline: false,
      matchedNetworkConditions: [{urlPattern: '', ...network}],
    });
  }
  if (mode === 'interrupted') {
    subscribe(event => {
      if (event.method !== 'Fetch.requestPaused') return;
      const pending = call('Fetch.failRequest', {requestId: event.params.requestId, errorReason: 'ConnectionReset'});
      interruptions.push(pending);
    });
    await call('Fetch.enable', {patterns: [{
      urlPattern: pageURL.origin + background, resourceType: 'Image', requestStage: 'Request',
    }]});
  }
  return {
    profile: {mode, cacheDisabled: true, ...(mode === 'local' ? {} : network)},
    async reconnect() {
      if (mode !== 'interrupted') throw Error('Unexpected reconnect outside interruption test');
      await Promise.all(interruptions);
      await call('Fetch.disable');
      await call('Network.emulateNetworkConditionsByRule', {offline: false, matchedNetworkConditions: []});
      return {interruptedRequests: interruptions.length, error: 'ConnectionReset', throttleRemoved: true};
    },
  };
}

module.exports = {configure};
