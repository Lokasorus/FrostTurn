import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { isCurrent, OPERATOR_DATE_INDEX, type PlanRecord, type ProfileRecord, type RecordValue, type Repository } from './repository';

function storedItem(pk: string, value: RecordValue) {
  return {
    pk, value,
    ...(value.expiresAt === undefined ? {} : { expiresAt: value.expiresAt }),
    ...(value.kind === 'plan' && value.operator && value.plan.date ? { operator: value.operator, scheduledDate: value.plan.date } : {}),
  };
}

function isConflict(error: unknown) {
  return error instanceof Error && error.name === 'ConditionalCheckFailedException';
}

export class DynamoRepository implements Repository {
  constructor(
    private readonly tableName: string,
    private readonly client = DynamoDBDocumentClient.from(new DynamoDBClient({})),
  ) {}

  async get(pk: string) {
    const { Item } = await this.client.send(new GetCommand({ TableName: this.tableName, Key: { pk }, ConsistentRead: true }));
    const value = Item?.value as RecordValue | undefined;
    return value && isCurrent(value) ? value : null;
  }

  async create(pk: string, value: RecordValue) {
    try {
      await this.client.send(new PutCommand({ TableName: this.tableName, Item: storedItem(pk, value), ConditionExpression: 'attribute_not_exists(pk)' }));
      return true;
    } catch (error) {
      if (isConflict(error)) return false;
      throw error;
    }
  }

  async update(pk: string, version: number, value: PlanRecord) {
    try {
      await this.client.send(new PutCommand({
        TableName: this.tableName,
        Item: storedItem(pk, value),
        ConditionExpression: '#value.#plan.#version = :version AND (attribute_not_exists(#expires) OR #expires > :now)',
        ExpressionAttributeNames: { '#value': 'value', '#plan': 'plan', '#version': 'version', '#expires': 'expiresAt' },
        ExpressionAttributeValues: { ':version': version, ':now': Math.floor(Date.now() / 1000) },
      }));
      return true;
    } catch (error) {
      if (isConflict(error)) return false;
      throw error;
    }
  }

  async upcomingDates(operator: string, from: string) {
    const { Items } = await this.client.send(new QueryCommand({
      TableName: this.tableName, IndexName: OPERATOR_DATE_INDEX, Limit: 15,
      KeyConditionExpression: '#operator = :operator AND scheduledDate >= :from',
      ExpressionAttributeNames: { '#operator': 'operator' },
      ExpressionAttributeValues: { ':operator': operator, ':from': from },
      ProjectionExpression: 'scheduledDate',
    }));
    return (Items ?? []).map((item) => String(item.scheduledDate));
  }

  async updateProfile(pk: string, version: number, value: ProfileRecord) {
    try {
      await this.client.send(new PutCommand({
        TableName: this.tableName, Item: storedItem(pk, value),
        ConditionExpression: '#value.#version = :version',
        ExpressionAttributeNames: { '#value': 'value', '#version': 'version' },
        ExpressionAttributeValues: { ':version': version },
      }));
      return true;
    } catch (error) {
      if (isConflict(error)) return false;
      throw error;
    }
  }
}
