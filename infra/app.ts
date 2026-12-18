import { App } from 'aws-cdk-lib';
import { FrostTurnStack } from './stack';

const app = new App();
new FrostTurnStack(app, 'FrostTurn', {
  description: 'FrostTurn | Shared irrigation scheduling for Winter Hacks',
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'ap-south-1' },
});
