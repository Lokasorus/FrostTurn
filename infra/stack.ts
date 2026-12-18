import { Duration, Fn, RemovalPolicy, Stack, CfnOutput, CfnParameter, CfnCondition, type StackProps } from 'aws-cdk-lib';
import * as apigateway from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as deployment from 'aws-cdk-lib/aws-s3-deployment';
import type { Construct } from 'constructs';

export class FrostTurnStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const table = new dynamodb.Table(this, 'Plans', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const apiLogs = new logs.LogGroup(this, 'ApiFunctionLogs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const handler = new NodejsFunction(this, 'SchedulerApi', {
      runtime: lambda.Runtime.NODEJS_22_X,
      entry: 'server/lambda.ts',
      handler: 'handler',
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(8),
      tracing: lambda.Tracing.ACTIVE,
      logGroup: apiLogs,
      environment: { TABLE_NAME: table.tableName },
      bundling: { minify: true, target: 'node22', bundleAwsSDK: true },
    });
    table.grant(handler, 'dynamodb:GetItem', 'dynamodb:PutItem');

    const gateway = new apigateway.HttpApi(this, 'HttpApi');
    const integration = new HttpLambdaIntegration('SchedulerIntegration', handler);
    const routes = [
      ['/api/health', [apigateway.HttpMethod.GET]],
      ['/api/plans', [apigateway.HttpMethod.POST]],
      ['/api/plan', [apigateway.HttpMethod.GET, apigateway.HttpMethod.PATCH]],
      ['/api/share', [apigateway.HttpMethod.POST]],
      ['/api/grower', [apigateway.HttpMethod.GET]],
    ] as const;
    const routeResources = routes.flatMap(([path, methods]) => gateway.addRoutes({ path, methods: [...methods], integration }));
    const accessLogs = new logs.LogGroup(this, 'HttpAccessLogs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const stage = gateway.defaultStage?.node.defaultChild as apigateway.CfnStage;
    stage.node.addDependency(...routeResources);
    stage.defaultRouteSettings = { throttlingRateLimit: 40, throttlingBurstLimit: 80 };
    stage.routeSettings = {
      'POST /api/plans': { throttlingRateLimit: 2, throttlingBurstLimit: 5 },
      'POST /api/share': { throttlingRateLimit: 4, throttlingBurstLimit: 8 },
    };
    stage.accessLogSettings = { destinationArn: accessLogs.logGroupArn, format: JSON.stringify({
      requestId: '$context.requestId', method: '$context.httpMethod', status: '$context.status',
      responseLength: '$context.responseLength', integrationLatency: '$context.integration.latency',
    }) };

    const bucket = new s3.Bucket(this, 'Frontend', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });
    const securityHeaders = new cloudfront.ResponseHeadersPolicy(this, 'FrontendHeaders', {
      securityHeadersBehavior: {
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: { referrerPolicy: cloudfront.HeadersReferrerPolicy.NO_REFERRER, override: true },
        strictTransportSecurity: { accessControlMaxAge: Duration.days(365), includeSubdomains: true, override: true },
        contentSecurityPolicy: {
          contentSecurityPolicy: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
          override: true,
        },
      },
    });
    const apiDomain = Fn.select(2, Fn.split('/', gateway.apiEndpoint));
    const edge = new cloudfront.Distribution(this, 'Edge', {
      defaultRootObject: 'index.html',
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: securityHeaders,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      },
      additionalBehaviors: {
        'api/*': {
          origin: new origins.HttpOrigin(apiDomain, { protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY }),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        },
      },
    });
    new deployment.BucketDeployment(this, 'UploadFrontend', {
      destinationBucket: bucket,
      sources: [deployment.Source.asset('dist')],
      distribution: edge,
      distributionPaths: ['/', '/index.html', '/mustard-field.webp', '/fonts/*'],
    });

    new cloudwatch.Alarm(this, 'FunctionErrorAlarm', {
      metric: handler.metricErrors({ period: Duration.minutes(1) }),
      threshold: 5,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    new cloudwatch.Alarm(this, 'TableThrottleAlarm', {
      metric: table.metric('WriteThrottleEvents', { period: Duration.minutes(1), statistic: 'Sum' }),
      threshold: 5,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });

    const budgetEmail = new CfnParameter(this, 'BudgetEmail', {
      type: 'String', default: '', description: 'Optional email for account-wide AWS forecast and actual cost alerts.',
    });
    const emailProvided = new CfnCondition(this, 'HasBudgetEmail', {
      expression: Fn.conditionNot(Fn.conditionEquals(budgetEmail.valueAsString, '')),
    });
    const budget = new budgets.CfnBudget(this, 'MonthlyBudget', {
      budget: { budgetLimit: { amount: 15, unit: 'USD' }, budgetName: 'FrostTurn monthly account cost alert', budgetType: 'COST', timeUnit: 'MONTHLY' },
      notificationsWithSubscribers: [{
        notification: { comparisonOperator: 'GREATER_THAN', notificationType: 'ACTUAL', threshold: 80, thresholdType: 'PERCENTAGE' },
        subscribers: [{ address: budgetEmail.valueAsString, subscriptionType: 'EMAIL' }],
      }, {
        notification: { comparisonOperator: 'GREATER_THAN', notificationType: 'FORECASTED', threshold: 100, thresholdType: 'PERCENTAGE' },
        subscribers: [{ address: budgetEmail.valueAsString, subscriptionType: 'EMAIL' }],
      }],
    });
    budget.cfnOptions.condition = emailProvided;

    new CfnOutput(this, 'WebsiteUrl', { value: `https://${edge.distributionDomainName}` });
    new CfnOutput(this, 'HealthUrl', { value: `https://${edge.distributionDomainName}/api/health` });
    new CfnOutput(this, 'PlanTable', { value: table.tableName });
  }
}
