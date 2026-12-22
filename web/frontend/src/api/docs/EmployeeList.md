# EmployeeList


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**maxActive** | **number** | office.maxActive, how many may be at work at once; 0 &#x3D; no limit | [default to undefined]
**active** | **number** | How many sessions run right now | [default to undefined]
**employees** | [**Array&lt;Employee&gt;**](Employee.md) |  | [default to undefined]

## Example

```typescript
import { EmployeeList } from './api';

const instance: EmployeeList = {
    maxActive,
    active,
    employees,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
