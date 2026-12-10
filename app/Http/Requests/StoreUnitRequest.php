<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreUnitRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->hasAnyRole(['admin', 'manager']) ?? false;
    }

    public function rules(): array
    {
        $unitId = $this->route('unit')?->id;

        return [
            'no_unit' => ['required', 'string', 'max:255', Rule::unique('units', 'no_unit')->ignore($unitId)],
            'jenis_unit' => ['required', Rule::in(['Bus', 'Light Vehicle'])],
            'no_lambung' => ['nullable', 'string', 'max:50'],
            'status' => ['required', Rule::in(['active', 'inactive'])],
            'department' => ['nullable', 'string', 'max:255'],
            'site_id' => ['nullable', 'integer', Rule::exists('sites', 'id')->where('status', 'active')->whereNull('deleted_at')],
            // Kepemilikan & vendor hanya diatur admin (menu rental khusus admin)
            'ownership' => ['sometimes', Rule::in(['asset', 'rental'])],
            'vendor_id' => ['nullable', 'required_if:ownership,rental', 'integer', Rule::exists('vendors', 'id')],
        ];
    }

    public function messages(): array
    {
        return ['vendor_id.required_if' => 'Unit rental wajib dikaitkan ke vendor.'];
    }

    /** Data unit tersimpan; field rental diabaikan untuk non-admin. */
    public function unitData(): array
    {
        $data = $this->validated();

        if (! $this->user()->hasRole('admin')) {
            unset($data['ownership'], $data['vendor_id']);

            return $data;
        }

        if (($data['ownership'] ?? 'asset') === 'asset') {
            $data['vendor_id'] = null;
        }

        return $data;
    }
}
